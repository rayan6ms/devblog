-- Performance indexes for hot queries (trending views, profile tabs, comments, drafts, related posts).
CREATE INDEX IF NOT EXISTS "UserView_createdAt_postId_idx"
    ON "UserView" ("createdAt" DESC, "postId");

CREATE INDEX IF NOT EXISTS "UserView_userId_createdAt_idx"
    ON "UserView" ("userId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "UserBookmark_userId_createdAt_idx"
    ON "UserBookmark" ("userId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "Comment_postId_postedAt_idx"
    ON "Comment" ("postId", "postedAt" DESC, "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "Comment_authorId_postedAt_idx"
    ON "Comment" ("authorId", "postedAt" DESC);

CREATE INDEX IF NOT EXISTS "Account_userId_idx"
    ON "Account" ("userId");

CREATE INDEX IF NOT EXISTS "Post_authorId_status_updatedAt_idx"
    ON "Post" ("authorId", "status", "updatedAt" DESC);

CREATE INDEX IF NOT EXISTS "Post_published_views_postedAt_idx"
    ON "Post" ("views" DESC, "postedAt" DESC)
    WHERE "status" = 'published';

CREATE INDEX IF NOT EXISTS "Post_published_tags_gin_idx"
    ON "Post" USING GIN ("tags")
    WHERE "status" = 'published';
