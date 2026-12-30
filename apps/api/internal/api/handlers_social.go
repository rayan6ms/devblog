package api

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/danielgtaylor/huma/v2"

	"github.com/rayan6ms/devblog/apps/api/internal/auth"
	"github.com/rayan6ms/devblog/apps/api/internal/domain"
	"github.com/rayan6ms/devblog/apps/api/internal/storage"
	"github.com/rayan6ms/devblog/apps/api/internal/store"
)

// CreateCommentPayload is the body for POST /api/comments.
type CreateCommentPayload struct {
	PostID string `json:"postId" minLength:"1"`
	Text   string `json:"text" minLength:"1" maxLength:"2000"`
}

// CreateFeedbackPayload is the body for POST /api/feedback.
type CreateFeedbackPayload struct {
	UserID string `json:"userId,omitempty"`
	PostID string `json:"postId" minLength:"1"`
	Score  int    `json:"score"`
}

// SaveProgressPayload is the body for POST /api/progress.
type SaveProgressPayload struct {
	Post           string `json:"post" minLength:"1"`
	PercentageRead int    `json:"percentageRead"`
}

// UpdateProfilePayload is the body for PATCH /api/user.
type UpdateProfilePayload struct {
	Name           string             `json:"name" minLength:"2" maxLength:"60"`
	Handle         string             `json:"handle" minLength:"1" maxLength:"50"`
	Description    string             `json:"description,omitempty" maxLength:"300"`
	AvatarMode     string             `json:"avatarMode" enum:"provider,generated,custom"`
	ProfilePicture string             `json:"profilePicture,omitempty"`
	SocialLinks    domain.SocialLinks `json:"socialLinks"`
	Password       *struct {
		CurrentPassword string `json:"currentPassword,omitempty"`
		NewPassword     string `json:"newPassword,omitempty"`
		ConfirmPassword string `json:"confirmPassword,omitempty"`
	} `json:"password,omitempty"`
}

// UpdateUserRolePayload is the body for PATCH /api/admin/users/{id}.
type UpdateUserRolePayload struct {
	Role string `json:"role" enum:"member,volunteer,writer,vip,admin,owner"`
}

// DeleteUploadPayload is the body for DELETE /api/upload.
type DeleteUploadPayload struct {
	URLs []string `json:"urls"`
}

func (s *Server) registerSocialRoutes() {
	// GET /api/comments
	type ListCommentsInput struct {
		PostID string `query:"postId" required:"true"`
	}
	type ListCommentsOutput struct {
		Body []store.PostComment
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "listComments",
		Method:      http.MethodGet,
		Path:        "/api/comments",
		Summary:     "List comments for a published post",
		Tags:        []string{"Comments"},
	}, func(ctx context.Context, input *ListCommentsInput) (*ListCommentsOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		postID := strings.TrimSpace(input.PostID)
		if postID == "" {
			return nil, huma.Error400BadRequest("postId is required.")
		}
		comments, err := s.store.GetCommentsForPost(ctx, postID)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error404NotFound("Post not found")
			}
			return nil, huma.Error500InternalServerError("Unable to load comments.", err)
		}
		return &ListCommentsOutput{Body: comments}, nil
	})

	// POST /api/comments
	type CreateCommentInput struct {
		Body CreateCommentPayload
	}
	type CreateCommentOutput struct {
		Body store.PostComment
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID:   "createComment",
		Method:        http.MethodPost,
		Path:          "/api/comments",
		DefaultStatus: http.StatusCreated,
		Summary:       "Add a comment to a published post",
		Tags:          []string{"Comments"},
	}, func(ctx context.Context, input *CreateCommentInput) (*CreateCommentOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user, err := requireUser(ctx)
		if err != nil {
			return nil, err
		}
		text := strings.TrimSpace(input.Body.Text)
		if text == "" {
			return nil, huma.Error400BadRequest("Comment text is required.")
		}
		comment, err := s.store.CreateComment(ctx, user.ID, strings.TrimSpace(input.Body.PostID), text)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error404NotFound("Post not found")
			}
			return nil, huma.Error500InternalServerError("Unable to post comment.", err)
		}
		return &CreateCommentOutput{Body: *comment}, nil
	})

	// POST /api/feedback
	type FeedbackInput struct {
		Body CreateFeedbackPayload
	}
	type FeedbackOutput struct {
		Body struct {
			UserID string `json:"userId"`
			PostID string `json:"postId"`
			Score  int    `json:"score"`
		}
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "submitFeedback",
		Method:      http.MethodPost,
		Path:        "/api/feedback",
		Summary:     "Record feedback score for a post",
		Tags:        []string{"Engagement"},
	}, func(ctx context.Context, input *FeedbackInput) (*FeedbackOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user := auth.UserFromContext(ctx)
		userID := strings.TrimSpace(input.Body.UserID)
		if user != nil {
			userID = user.ID
		}
		if userID == "" {
			return nil, huma.Error401Unauthorized("Unauthorized")
		}
		if err := s.store.UpsertFeedback(ctx, userID, input.Body.PostID, input.Body.Score); err != nil {
			return nil, huma.Error500InternalServerError("Unable to save feedback.", err)
		}
		out := &FeedbackOutput{}
		out.Body.UserID = userID
		out.Body.PostID = input.Body.PostID
		out.Body.Score = input.Body.Score
		return out, nil
	})

	// GET /api/progress
	type GetProgressInput struct {
		PostID string `query:"postId" required:"true"`
	}
	type GetProgressOutput struct {
		Body struct {
			UserID         string `json:"userId"`
			PostID         string `json:"postId"`
			PercentageRead int    `json:"percentageRead"`
		}
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "getReadingProgress",
		Method:      http.MethodGet,
		Path:        "/api/progress",
		Summary:     "Get authenticated user's reading progress for a post",
		Tags:        []string{"Engagement"},
	}, func(ctx context.Context, input *GetProgressInput) (*GetProgressOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user, err := requireUser(ctx)
		if err != nil {
			return nil, err
		}
		pct, err := s.store.GetReadingProgress(ctx, user.ID, strings.TrimSpace(input.PostID))
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error404NotFound("Progress not found")
			}
			return nil, huma.Error500InternalServerError("Unable to load progress.", err)
		}
		out := &GetProgressOutput{}
		out.Body.UserID = user.ID
		out.Body.PostID = input.PostID
		out.Body.PercentageRead = pct
		return out, nil
	})

	// POST /api/progress
	type SaveProgressInput struct {
		Body SaveProgressPayload
	}
	type SaveProgressOutput struct {
		Body struct {
			PostID         string `json:"postId"`
			PercentageRead int    `json:"percentageRead,omitempty"`
			Saved          bool   `json:"saved"`
			Cleared        bool   `json:"cleared,omitempty"`
			Ignored        bool   `json:"ignored,omitempty"`
		}
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "saveReadingProgress",
		Method:      http.MethodPost,
		Path:        "/api/progress",
		Summary:     "Save or clear authenticated user's reading progress",
		Tags:        []string{"Engagement"},
	}, func(ctx context.Context, input *SaveProgressInput) (*SaveProgressOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user, err := requireUser(ctx)
		if err != nil {
			return nil, err
		}
		saved, cleared, ignored, pct, err := s.store.SaveReadingProgress(ctx, user.ID, strings.TrimSpace(input.Body.Post), input.Body.PercentageRead)
		if err != nil {
			return nil, huma.Error500InternalServerError("Unable to save progress.", err)
		}
		out := &SaveProgressOutput{}
		out.Body.PostID = input.Body.Post
		out.Body.Saved = saved
		out.Body.Cleared = cleared
		out.Body.Ignored = ignored
		out.Body.PercentageRead = pct
		return out, nil
	})

	// GET /api/user
	type CurrentUserProfileInput struct {
		Lang string `query:"lang" doc:"Target display locale"`
	}
	type UserProfileOutput struct {
		Body store.ProfileUser
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "getCurrentUserProfile",
		Method:      http.MethodGet,
		Path:        "/api/user",
		Summary:     "Get the authenticated user's full profile",
		Tags:        []string{"Users"},
	}, func(ctx context.Context, input *CurrentUserProfileInput) (*UserProfileOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user, err := requireUser(ctx)
		if err != nil {
			return nil, err
		}
		profile, err := s.store.FindUserProfile(ctx, user.ID, user.ID, input.Lang)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error404NotFound("User not found")
			}
			return nil, huma.Error500InternalServerError("Unable to load profile.", err)
		}
		return &UserProfileOutput{Body: *profile}, nil
	})

	// PATCH /api/user
	type UpdateProfileInput struct {
		Lang string `query:"lang" doc:"Target display locale"`
		Body UpdateProfilePayload
	}
	type UpdateProfileOutput struct {
		SetCookie http.Cookie `header:"Set-Cookie"`
		Body      store.ProfileUser
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "updateCurrentUserProfile",
		Method:      http.MethodPatch,
		Path:        "/api/user",
		Summary:     "Update the authenticated user's profile and optional password",
		Tags:        []string{"Users"},
	}, func(ctx context.Context, input *UpdateProfileInput) (*UpdateProfileOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user, err := requireUser(ctx)
		if err != nil {
			return nil, err
		}
		social := domain.NormalizeSocialLinks(input.Body.SocialLinks)
		if socialErrs := domain.ValidateSocialLinks(social); len(socialErrs) > 0 {
			return nil, huma.Error400BadRequest("Invalid social links.")
		}
		if input.Body.AvatarMode == "custom" {
			if strings.TrimSpace(input.Body.ProfilePicture) == "" {
				return nil, huma.Error400BadRequest("Upload a JPG, PNG, or WEBP image.")
			}
			if msg := domain.ValidateCustomAvatarDataURL(input.Body.ProfilePicture); msg != "" {
				return nil, huma.Error400BadRequest(msg)
			}
		}
		if handleErr := domain.ValidateHandle(input.Body.Handle); handleErr != "" {
			return nil, huma.Error400BadRequest(handleErr)
		}

		currentRow, err := s.store.FindAuthUserByID(ctx, user.ID)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error404NotFound("User not found")
			}
			return nil, huma.Error500InternalServerError("Unable to load user.", err)
		}

		var newPasswordHash *string
		if input.Body.Password != nil {
			pw := input.Body.Password
			pwErrs := domain.ValidatePasswordUpdate(pw.CurrentPassword, pw.NewPassword, pw.ConfirmPassword, currentRow.PasswordHash != "")
			if len(pwErrs) > 0 {
				for _, msg := range pwErrs {
					return nil, huma.Error400BadRequest(msg)
				}
			}
			if pw.NewPassword != "" {
				if currentRow.PasswordHash != "" && !domain.VerifyPassword(pw.CurrentPassword, currentRow.PasswordHash) {
					return nil, huma.Error400BadRequest("Current password is incorrect.")
				}
				hashed, hashErr := domain.HashPassword(pw.NewPassword)
				if hashErr != nil {
					return nil, huma.Error500InternalServerError("Unable to hash password.", hashErr)
				}
				newPasswordHash = &hashed
			}
		}

		updated, err := s.store.UpdateUserProfile(ctx, user.ID, store.UpdateProfileInput{
			Name:            strings.TrimSpace(input.Body.Name),
			Handle:          strings.TrimSpace(input.Body.Handle),
			Description:     strings.TrimSpace(input.Body.Description),
			AvatarMode:      input.Body.AvatarMode,
			ProfilePicture:  strings.TrimSpace(input.Body.ProfilePicture),
			SocialLinks:     social,
			NewPasswordHash: newPasswordHash,
			Locale:          input.Lang,
		})
		if err != nil {
			if errors.Is(err, store.ErrConflict) {
				return nil, huma.Error409Conflict("That handle is already taken.")
			}
			return nil, huma.Error500InternalServerError("Unable to save profile.", err)
		}
		nextPasswordHash := currentRow.PasswordHash
		if newPasswordHash != nil {
			nextPasswordHash = *newPasswordHash
		}
		emailStr := currentRow.Email
		if updated.Email != nil && *updated.Email != "" {
			emailStr = *updated.Email
		}
		sessionUser := store.BuildSessionUser(&store.AuthUserRow{
			ID:           updated.ID,
			Name:         updated.Name,
			Email:        emailStr,
			PasswordHash: nextPasswordHash,
			Username:     updated.Username,
			Slug:         updated.Slug,
			Role:         updated.Role,
		}, s.auth.PasswordVersion(nextPasswordHash))
		cookie, cookieErr := s.auth.NewSessionCookie(sessionUser)
		if cookieErr != nil {
			return nil, huma.Error500InternalServerError("Unable to refresh session.", cookieErr)
		}
		return &UpdateProfileOutput{SetCookie: cookie, Body: *updated}, nil
	})

	// GET /api/user/{slug}
	type UserBySlugInput struct {
		Slug string `path:"slug"`
		Lang string `query:"lang" doc:"Target display locale"`
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "getUserProfileBySlug",
		Method:      http.MethodGet,
		Path:        "/api/user/{slug}",
		Summary:     "Get a public or self user profile by slug, username, or ID",
		Tags:        []string{"Users"},
	}, func(ctx context.Context, input *UserBySlugInput) (*UserProfileOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		viewer := auth.UserFromContext(ctx)
		viewerID := ""
		if viewer != nil {
			viewerID = viewer.ID
		}
		key := input.Slug
		if key == "me" {
			if viewerID == "" {
				return nil, huma.Error401Unauthorized("Authentication required.")
			}
			key = viewerID
		}
		profile, err := s.store.FindUserProfile(ctx, key, viewerID, input.Lang)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error404NotFound("User not found")
			}
			return nil, huma.Error500InternalServerError("Unable to load user profile.", err)
		}
		return &UserProfileOutput{Body: *profile}, nil
	})

	// GET /api/admin/users
	type AdminUsersListOutput struct {
		Body struct {
			Users              []store.AdminManagedUser `json:"users"`
			PendingReviewPosts []store.AdminPendingPost `json:"pendingReviewPosts"`
		}
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "listAdminUsers",
		Method:      http.MethodGet,
		Path:        "/api/admin/users",
		Summary:     "List all users and pending-review posts for administration",
		Tags:        []string{"Admin"},
	}, func(ctx context.Context, _ *struct{}) (*AdminUsersListOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		user, err := requireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !domain.CanManageUsers(user.Role) {
			return nil, huma.Error403Forbidden("You do not have permission to manage users.")
		}
		users, err := s.store.ListAdminManagedUsers(ctx)
		if err != nil {
			return nil, huma.Error500InternalServerError("Unable to load users.", err)
		}
		pendingPosts, err := s.store.ListPendingReviewPosts(ctx)
		if err != nil {
			return nil, huma.Error500InternalServerError("Unable to load pending review posts.", err)
		}
		out := &AdminUsersListOutput{}
		out.Body.Users = users
		out.Body.PendingReviewPosts = pendingPosts
		return out, nil
	})

	// PATCH /api/admin/users/{id}
	type UpdateRoleInput struct {
		ID   string `path:"id"`
		Body UpdateUserRolePayload
	}
	type UpdateRoleOutput struct {
		Body struct {
			User store.AdminManagedUser `json:"user"`
		}
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "updateAdminUserRole",
		Method:      http.MethodPatch,
		Path:        "/api/admin/users/{id}",
		Summary:     "Update a user's authorization role",
		Tags:        []string{"Admin"},
	}, func(ctx context.Context, input *UpdateRoleInput) (*UpdateRoleOutput, error) {
		if s.store == nil {
			return nil, huma.Error503ServiceUnavailable("database unavailable")
		}
		actor, err := requireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !domain.CanManageUsers(actor.Role) {
			return nil, huma.Error403Forbidden("You do not have permission to manage users.")
		}
		if input.ID == actor.ID {
			return nil, huma.Error400BadRequest("You cannot change your own role from this page.")
		}
		nextRole, ok := domain.ParseRole(input.Body.Role)
		if !ok {
			return nil, huma.Error400BadRequest("Invalid role payload.")
		}
		target, err := s.store.FindAuthUserByID(ctx, input.ID)
		if err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, huma.Error404NotFound("User not found.")
			}
			return nil, huma.Error500InternalServerError("Unable to load target user.", err)
		}
		if !domain.CanManageUserRole(actor.Role, target.Role) {
			return nil, huma.Error403Forbidden("You do not have permission to edit this user.")
		}
		if !domain.CanAssignUserRole(actor.Role, nextRole) {
			return nil, huma.Error403Forbidden("You do not have permission to assign that role.")
		}
		if domain.IsOwnerEmail(target.Email, s.cfg.OwnerEmail) && nextRole != domain.RoleOwner {
			return nil, huma.Error400BadRequest("Remove this email from OWNER_EMAIL before lowering its role.")
		}

		updated, err := s.store.UpdateUserRole(ctx, target.ID, nextRole)
		if err != nil {
			return nil, huma.Error500InternalServerError("Unable to update user role.", err)
		}
		out := &UpdateRoleOutput{}
		out.Body.User = *updated
		return out, nil
	})

	// DELETE /api/upload (OpenAPI-documented)
	type DeleteUploadInput struct {
		Body DeleteUploadPayload
	}
	type DeleteUploadOutput struct {
		Body struct {
			Deleted int `json:"deleted"`
		}
	}
	huma.Register(s.humaAPI, huma.Operation{
		OperationID: "deleteUploadedImages",
		Method:      http.MethodDelete,
		Path:        "/api/upload",
		Summary:     "Delete previously uploaded post images",
		Tags:        []string{"Media"},
	}, func(ctx context.Context, input *DeleteUploadInput) (*DeleteUploadOutput, error) {
		user, err := requireUser(ctx)
		if err != nil {
			return nil, err
		}
		if !domain.CanWriteRole(user.Role) {
			return nil, huma.Error403Forbidden("You do not have permission to delete images.")
		}
		if len(input.Body.URLs) == 0 {
			return &DeleteUploadOutput{}, nil
		}
		deleted, err := s.storage.Delete(ctx, input.Body.URLs)
		if err != nil {
			if errors.Is(err, storage.ErrNotConfigured) {
				return nil, huma.Error500InternalServerError("Media storage is not configured.")
			}
			return nil, huma.Error500InternalServerError("Unable to delete image right now.", err)
		}
		out := &DeleteUploadOutput{}
		out.Body.Deleted = deleted
		return out, nil
	})

	// POST /api/upload (multipart form upload via Chi handler)
	s.router.Post("/api/upload", s.handleUploadImage)
}

func (s *Server) handleUploadImage(w http.ResponseWriter, r *http.Request) {
	user := auth.UserFromContext(r.Context())
	if user == nil || user.ID == "" {
		writeJSONError(w, http.StatusUnauthorized, "Unauthorized")
		return
	}
	if !domain.CanWriteRole(user.Role) {
		writeJSONError(w, http.StatusForbidden, "You do not have permission to upload images.")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, domain.MaxUploadBytes+512*1024)
	if err := r.ParseMultipartForm(domain.MaxUploadBytes + 256*1024); err != nil { //nolint:gosec // r.Body is strictly bounded above by http.MaxBytesReader
		writeJSONError(w, http.StatusBadRequest, "Image file is required and must be 4MB or smaller.")
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		writeJSONError(w, http.StatusBadRequest, "Image file is required.")
		return
	}
	defer func() { _ = file.Close() }() //nolint:errcheck // best-effort close

	data, err := io.ReadAll(io.LimitReader(file, domain.MaxUploadBytes+1))
	if err != nil {
		writeJSONError(w, http.StatusBadRequest, "Unable to read uploaded file.")
		return
	}
	if len(data) == 0 {
		writeJSONError(w, http.StatusBadRequest, "Image file is required.")
		return
	}
	if len(data) > domain.MaxUploadBytes {
		writeJSONError(w, http.StatusBadRequest, "Images must be 4MB or smaller.")
		return
	}

	contentType := header.Header.Get("Content-Type")
	if _, ok := domain.AllowedImageExtension(contentType); !ok {
		detected := http.DetectContentType(data)
		if _, okDetected := domain.AllowedImageExtension(detected); !okDetected {
			writeJSONError(w, http.StatusBadRequest, "Only JPG, PNG, WEBP, and GIF files are supported.")
			return
		}
		contentType = detected
	}

	uploaded, err := s.storage.Upload(r.Context(), header.Filename, contentType, data)
	if err != nil {
		s.logger.Error("media upload failed", "error", err)
		writeJSONError(w, http.StatusInternalServerError, "Unable to upload image right now.")
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(map[string]any{ //nolint:errcheck // response write error is terminal
		"url":  uploaded.URL,
		"name": uploaded.Name,
		"size": uploaded.Size,
	})
}

func writeJSONError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": message}) //nolint:errcheck // response write error is terminal
}
