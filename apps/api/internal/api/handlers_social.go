package api

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"golang.org/x/sync/errgroup"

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
			return nil, s.internalError("Unable to load comments.", err)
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
			return nil, s.internalError("Unable to post comment.", err)
		}
		return &CreateCommentOutput{Body: *comment}, nil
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
			return nil, s.internalError("Unable to load progress.", err)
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
			return nil, s.internalError("Unable to save progress.", err)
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
		CacheControl string `header:"Cache-Control"`
		Vary         string `header:"Vary"`
		Body         store.ProfileUser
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
			return nil, s.internalError("Unable to load profile.", err)
		}
		return &UserProfileOutput{
			CacheControl: "private, no-store",
			Vary:         "Cookie",
			Body:         *profile,
		}, nil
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
		OperationID:  "updateCurrentUserProfile",
		Method:       http.MethodPatch,
		Path:         "/api/user",
		MaxBodyBytes: 4 * 1024 * 1024,
		Summary:      "Update the authenticated user's profile and optional password",
		Tags:         []string{"Users"},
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
			return nil, s.internalError("Unable to load user.", err)
		}

		var newPasswordHash *string
		if input.Body.Password != nil {
			pw := input.Body.Password
			pwErrs := domain.ValidatePasswordUpdate(pw.CurrentPassword, pw.NewPassword, pw.ConfirmPassword, currentRow.PasswordHash != "")
			if len(pwErrs) > 0 {
				for _, field := range []string{"currentPassword", "newPassword", "confirmPassword"} {
					if msg, ok := pwErrs[field]; ok {
						return nil, huma.Error400BadRequest(msg)
					}
				}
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
					return nil, s.internalError("Unable to hash password.", hashErr)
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
			return nil, s.internalError("Unable to save profile.", err)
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
			return nil, s.internalError("Unable to refresh session.", cookieErr)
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
			return nil, s.internalError("Unable to load user profile.", err)
		}
		cc := "public, s-maxage=300, stale-while-revalidate=600"
		if viewerID != "" {
			cc = "private, no-store"
		}
		return &UserProfileOutput{
			CacheControl: cc,
			Vary:         "Cookie",
			Body:         *profile,
		}, nil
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
		var (
			users        []store.AdminManagedUser
			pendingPosts []store.AdminPendingPost
		)
		g, gctx := errgroup.WithContext(ctx)
		g.Go(func() error {
			var qErr error
			users, qErr = s.store.ListAdminManagedUsers(gctx)
			return qErr
		})
		g.Go(func() error {
			var qErr error
			pendingPosts, qErr = s.store.ListPendingReviewPosts(gctx)
			return qErr
		})
		if err := g.Wait(); err != nil {
			return nil, s.internalError("Unable to load administration data.", err)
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
			return nil, s.internalError("Unable to load target user.", err)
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
			return nil, s.internalError("Unable to update user role.", err)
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
		if s.storage == nil {
			return nil, huma.Error500InternalServerError("Media storage is not configured.")
		}
		urlsToDelete := input.Body.URLs
		if !domain.CanManageAllPosts(user.Role) && s.store != nil {
			filtered, filterErr := s.store.FilterUnreferencedImageURLs(ctx, urlsToDelete)
			if filterErr != nil {
				return nil, s.internalError("Unable to verify image references right now.", filterErr)
			}
			urlsToDelete = filtered
		}
		if len(urlsToDelete) == 0 {
			return &DeleteUploadOutput{}, nil
		}
		deleted, err := s.storage.Delete(ctx, urlsToDelete)
		if err != nil {
			if errors.Is(err, storage.ErrNotConfigured) {
				return nil, huma.Error500InternalServerError("Media storage is not configured.")
			}
			return nil, s.internalError("Unable to delete image right now.", err)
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
	if s.storage == nil {
		writeJSONError(w, http.StatusInternalServerError, "Media storage is not configured.")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, domain.MaxUploadBytes+512*1024)
	mr, err := r.MultipartReader()
	if err != nil {
		writeJSONError(w, http.StatusBadRequest, "Image file is required and must be 4MB or smaller.")
		return
	}

	var (
		fileName string
		data     []byte
		found    bool
	)
	for {
		part, partErr := mr.NextPart()
		if errors.Is(partErr, io.EOF) {
			break
		}
		if partErr != nil {
			writeJSONError(w, http.StatusBadRequest, "Image file is required and must be 4MB or smaller.")
			return
		}
		if part.FormName() != "file" {
			_ = part.Close() //nolint:errcheck // best-effort close of unused multipart section
			continue
		}
		fileName = part.FileName()
		data, err = io.ReadAll(io.LimitReader(part, domain.MaxUploadBytes+1))
		_ = part.Close() //nolint:errcheck // best-effort close
		if err != nil {
			writeJSONError(w, http.StatusBadRequest, "Unable to read uploaded file.")
			return
		}
		found = true
		break
	}
	if !found || len(data) == 0 {
		writeJSONError(w, http.StatusBadRequest, "Image file is required.")
		return
	}
	if len(data) > domain.MaxUploadBytes {
		writeJSONError(w, http.StatusBadRequest, "Images must be 4MB or smaller.")
		return
	}

	// Always sniff file magic bytes rather than trusting the client-supplied Content-Type header.
	contentType := http.DetectContentType(data)
	if _, ok := domain.AllowedImageExtension(contentType); !ok {
		writeJSONError(w, http.StatusBadRequest, "Only JPG, PNG, WEBP, and GIF files are supported.")
		return
	}

	uploaded, err := s.storage.Upload(r.Context(), fileName, contentType, data)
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
