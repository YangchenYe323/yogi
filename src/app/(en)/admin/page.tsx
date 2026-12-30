"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

type AdminJob = {
  status: string;
  resources: string[];
  error: string | null;
  attempts: number;
  maxAttempts: number;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
};

type AdminPhoto = {
  id: string;
  slug: string;
  title: string;
  caption: string;
  locationLabel: string | null;
  tags: string[];
  tagIds: string[];
  isPublic: boolean;
  isHidden: boolean;
  createdAt: string;
  takenOn: string | null;
  originalFilename: string;
  camera: string | null;
  lens: string | null;
  previewUrl: string | null;
  previewOgUrl: string | null;
  job: AdminJob | null;
};

type AdminTag = {
  id: string;
  name: string;
  photoCount?: number;
};

type UploadPhase = "idle" | "signing" | "uploading" | "confirming" | "done" | "error";

async function readError(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => null);
  return typeof body?.error === "string" ? body.error : fallback;
}

function formatBytes(value: number | null | undefined): string {
  if (!value) return "";
  return `${(value / 1_048_576).toFixed(value > 10_485_760 ? 0 : 1)} MB`;
}

function jobLabel(photo: AdminPhoto): string {
  if (photo.isPublic && photo.isHidden) return "Hidden";
  if (photo.isPublic) return "Live";
  return photo.job?.status ?? "no job";
}

export default function AdminPage() {
  const [auth, setAuth] = useState<"checking" | "in" | "out">("checking");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [photos, setPhotos] = useState<AdminPhoto[]>([]);
  const [refreshError, setRefreshError] = useState("");
  const [originalFile, setOriginalFile] = useState<File | null>(null);
  const [renderFile, setRenderFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [locationLabel, setLocationLabel] = useState("");
  const [tagList, setTagList] = useState<AdminTag[]>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [newTagName, setNewTagName] = useState("");
  const [tagError, setTagError] = useState("");
  const [tagSaving, setTagSaving] = useState(false);
  const [phase, setPhase] = useState<UploadPhase>("idle");
  const [uploadMessage, setUploadMessage] = useState("");
  const [pendingHiddenId, setPendingHiddenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editCaption, setEditCaption] = useState("");
  const [editLocationLabel, setEditLocationLabel] = useState("");
  const [editTagIds, setEditTagIds] = useState<string[]>([]);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const originalInput = useRef<HTMLInputElement>(null);
  const renderInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/photos/", { cache: "no-store" });
      if (response.status === 401) {
        setAuth("out");
        return;
      }
      if (!response.ok) throw new Error(await readError(response, "Could not load photos"));
      const body = await response.json();
      setPhotos(Array.isArray(body.photos) ? body.photos : []);
      setRefreshError("");
    } catch (error) {
      setRefreshError(error instanceof Error ? error.message : "Could not load photos");
    }
  }, []);

  const refreshTags = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/tags/", { cache: "no-store" });
      if (response.status === 401) {
        setAuth("out");
        return;
      }
      if (!response.ok) throw new Error(await readError(response, "Could not load tags"));
      const body = await response.json();
      setTagList(Array.isArray(body.tags) ? body.tags : []);
      setTagError("");
    } catch (error) {
      setTagError(error instanceof Error ? error.message : "Could not load tags");
    }
  }, []);

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/me/", { cache: "no-store" })
      .then((response) => response.json())
      .then((body) => {
        if (!alive) return;
        setAuth(body.authenticated ? "in" : "out");
      })
      .catch(() => {
        if (alive) setAuth("out");
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (auth !== "in") return;
    void refresh();
    const timer = setInterval(() => void refresh(), 3000);
    return () => clearInterval(timer);
  }, [auth, refresh]);

  useEffect(() => {
    if (auth === "in") void refreshTags();
  }, [auth, refreshTags]);

  async function login(event: FormEvent) {
    event.preventDefault();
    setLoginError("");
    const response = await fetch("/api/auth/login/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (!response.ok) {
      setLoginError(await readError(response, "Login failed"));
      return;
    }
    setPassword("");
    setAuth("in");
  }

  async function logout() {
    await fetch("/api/auth/logout/", { method: "POST" });
    setAuth("out");
    setPhotos([]);
    setTagList([]);
    setSelectedTagIds([]);
    setNewTagName("");
    setTagError("");
    setEditingId(null);
    setEditError("");
  }

  function toggleTagId(tagId: string) {
    setSelectedTagIds((current) =>
      current.includes(tagId) ? current.filter((value) => value !== tagId) : [...current, tagId],
    );
  }

  function beginEdit(photo: AdminPhoto) {
    setEditingId(photo.id);
    setEditTitle(photo.title);
    setEditCaption(photo.caption);
    setEditLocationLabel(photo.locationLabel ?? "");
    setEditTagIds(photo.tagIds ?? []);
    setEditError("");
  }

  function cancelEdit() {
    setEditingId(null);
    setEditError("");
  }

  function toggleEditTagId(tagId: string) {
    setEditTagIds((current) =>
      current.includes(tagId) ? current.filter((value) => value !== tagId) : [...current, tagId],
    );
  }

  async function saveEdit(event: FormEvent, photo: AdminPhoto) {
    event.preventDefault();
    if (!editTitle.trim()) {
      setEditError("Title cannot be blank.");
      return;
    }
    setEditSaving(true);
    setEditError("");
    try {
      const response = await fetch(`/api/admin/photos/${photo.id}/`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim(),
          caption: editCaption.trim(),
          locationLabel: editLocationLabel.trim(),
          tagIds: editTagIds,
        }),
      });
      if (response.status === 401) {
        setAuth("out");
        throw new Error("Session expired. Sign in again.");
      }
      if (!response.ok) throw new Error(await readError(response, "Could not save the photo"));
      setEditingId(null);
      await refresh();
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "Could not save the photo");
    } finally {
      setEditSaving(false);
    }
  }

  async function addTag() {
    if (tagSaving) return;
    const name = newTagName.trim();
    if (!name) {
      setTagError("Enter a tag name first.");
      return;
    }
    setTagSaving(true);
    setTagError("");
    try {
      const response = await fetch("/api/admin/tags/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (response.status === 401) {
        setAuth("out");
        throw new Error("Session expired. Sign in again.");
      }
      if (!response.ok) throw new Error(await readError(response, "Could not add the tag"));
      const body = await response.json();
      const tag = body.tag as AdminTag;
      setTagList((current) =>
        [...current.filter((item) => item.id !== tag.id), tag].sort((a, b) =>
          a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
        ),
      );
      setSelectedTagIds((current) => (current.includes(tag.id) ? current : [...current, tag.id]));
      setNewTagName("");
    } catch (error) {
      setTagError(error instanceof Error ? error.message : "Could not add the tag");
    } finally {
      setTagSaving(false);
    }
  }

  function chooseOriginal(file: File | null) {
    setOriginalFile(file);
    if (file && !title.trim()) setTitle(file.name.replace(/\.[^.]+$/, ""));
  }

  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!originalFile || !renderFile) {
      setPhase("error");
      setUploadMessage("Choose both the RAF original and the rendered JPEG.");
      return;
    }
    if (!/\.raf$/i.test(originalFile.name)) {
      setPhase("error");
      setUploadMessage("The original file must be a .RAF.");
      return;
    }
    if (!/\.jpe?g$/i.test(renderFile.name)) {
      setPhase("error");
      setUploadMessage("The rendered master must be a .jpg or .jpeg.");
      return;
    }
    if (!title.trim()) {
      setPhase("error");
      setUploadMessage("Title is required.");
      return;
    }

    try {
      setPhase("signing");
      setUploadMessage("Signing upload URLs…");
      const signResponse = await fetch("/api/admin/uploads/sign/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ originalFilename: originalFile.name, renderFilename: renderFile.name }),
      });
      if (signResponse.status === 401) {
        setAuth("out");
        throw new Error("Session expired. Sign in again.");
      }
      if (!signResponse.ok) throw new Error(await readError(signResponse, "Could not prepare the upload"));
      const signed = await signResponse.json();

      setPhase("uploading");
      setUploadMessage("Uploading RAF and JPEG to private R2…");
      const uploads = await Promise.all([
        fetch(signed.original.url, { method: "PUT", headers: signed.original.headers, body: originalFile }),
        fetch(signed.render.url, { method: "PUT", headers: signed.render.headers, body: renderFile }),
      ]);
      if (uploads.some((response) => !response.ok)) {
        throw new Error(`R2 upload failed (${uploads.map((response) => response.status).join(", ")}). Check the private bucket CORS.`);
      }

      setPhase("confirming");
      setUploadMessage("Creating photo and processing job…");
      const confirmResponse = await fetch("/api/admin/photos/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          originalKey: signed.original.key,
          renderKey: signed.render.key,
          originalFilename: originalFile.name,
          renderFilename: renderFile.name,
          title: title.trim(),
          caption: caption.trim(),
          locationLabel: locationLabel.trim(),
          tagIds: selectedTagIds,
        }),
      });
      if (!confirmResponse.ok) throw new Error(await readError(confirmResponse, "Could not confirm the upload"));

      setPhase("done");
      setUploadMessage("Uploaded. The Modal worker will process it now; the gallery below refreshes automatically.");
      setOriginalFile(null);
      setRenderFile(null);
      setTitle("");
      setCaption("");
      setLocationLabel("");
      setSelectedTagIds([]);
      if (originalInput.current) originalInput.current.value = "";
      if (renderInput.current) renderInput.current.value = "";
      await refresh();
    } catch (error) {
      setPhase("error");
      setUploadMessage(error instanceof Error ? error.message : "Upload failed");
    }
  }

  async function toggleHidden(photo: AdminPhoto) {
    setPendingHiddenId(photo.id);
    try {
      const response = await fetch(`/api/admin/photos/${photo.id}/`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isHidden: !photo.isHidden }),
      });
      if (!response.ok) throw new Error(await readError(response, "Could not update visibility"));
      await refresh();
    } catch (error) {
      setRefreshError(error instanceof Error ? error.message : "Could not update visibility");
    } finally {
      setPendingHiddenId(null);
    }
  }

  if (auth === "checking") {
    return (
      <section className="container admin-page">
        <p className="admin-muted">Checking session…</p>
      </section>
    );
  }

  if (auth === "out") {
    return (
      <section className="container admin-page">
        <div className="admin-login admin-card">
          <p className="eyebrow">Private area</p>
          <h1 className="admin-title">Admin</h1>
          <p className="admin-muted">
            Sign in with the local admin password. It is stored in <code>.env.local</code> as <code>ADMIN_PASSWORD</code>.
          </p>
          <form onSubmit={login} className="admin-form">
            <label className="admin-field">
              <span>Password</span>
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required autoFocus />
            </label>
            {loginError ? <p className="admin-error" role="alert">{loginError}</p> : null}
            <button type="submit" className="button button--primary">Sign in</button>
          </form>
        </div>
      </section>
    );
  }

  return (
    <section className="container admin-page">
      <div className="admin-head">
        <div>
          <p className="eyebrow">Local administration</p>
          <h1 className="admin-title">Photographs</h1>
          <p className="admin-muted">Upload a RAF and its Mac-rendered JPEG. The worker publishes each photo automatically once processing completes.</p>
          <p className="admin-muted admin-small">Location becomes the public heading (GPS coordinates are the fallback). The title is only for the URL and admin list; the caption/comments are shown with the photograph.</p>
        </div>
        <button type="button" className="button button--secondary button--small" onClick={() => void logout()}>
          Sign out
        </button>
      </div>

      <div className="admin-grid">
        <form className="admin-card admin-form" onSubmit={upload}>
          <h2 className="admin-card-title">Upload a pair</h2>
          <p className="admin-muted admin-small">Both files are required. Files go directly to private R2; no image bytes pass through this server.</p>

          <label className="admin-field">
            <span>RAF original</span>
            <input
              ref={originalInput}
              type="file"
              accept=".raf,.RAF"
              onChange={(event) => chooseOriginal(event.target.files?.[0] ?? null)}
            />
            {originalFile ? <small>{originalFile.name} · {formatBytes(originalFile.size)}</small> : null}
          </label>

          <label className="admin-field">
            <span>Rendered JPEG</span>
            <input
              ref={renderInput}
              type="file"
              accept=".jpg,.jpeg,image/jpeg"
              onChange={(event) => setRenderFile(event.target.files?.[0] ?? null)}
            />
            {renderFile ? <small>{renderFile.name} · {formatBytes(renderFile.size)}</small> : null}
          </label>

          <label className="admin-field">
            <span>Title (internal; used for the URL slug)</span>
            <input type="text" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} required />
          </label>

          <label className="admin-field">
            <span>Caption / comments</span>
            <textarea value={caption} onChange={(event) => setCaption(event.target.value)} rows={3} maxLength={5000} />
          </label>

          <label className="admin-field">
            <span>Location (shown as heading)</span>
            <input type="text" value={locationLabel} onChange={(event) => setLocationLabel(event.target.value)} placeholder="e.g. Jersey City, New Jersey" maxLength={200} />
          </label>

          <fieldset className="admin-field admin-tag-field">
            <legend>Tags</legend>
            {tagList.length === 0 ? (
              <p className="admin-muted admin-small">No tags yet. Add one below and it will be available for uploads.</p>
            ) : (
              <div className="admin-tag-options">
                {tagList.map((tag) => (
                  <label className="admin-tag-option" key={tag.id}>
                    <input
                      type="checkbox"
                      checked={selectedTagIds.includes(tag.id)}
                      onChange={() => toggleTagId(tag.id)}
                    />
                    <span>{tag.name}</span>
                  </label>
                ))}
              </div>
            )}
            <div className="admin-tag-add">
              <input
                type="text"
                aria-label="New tag name"
                value={newTagName}
                onChange={(event) => setNewTagName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void addTag();
                  }
                }}
                placeholder="New tag name"
                maxLength={80}
              />
              <button
                type="button"
                className="button button--secondary button--small"
                onClick={() => void addTag()}
                disabled={tagSaving}
              >
                {tagSaving ? "Adding…" : "Add tag"}
              </button>
            </div>
            {tagError ? <p className="admin-error admin-small" role="alert">{tagError}</p> : null}
          </fieldset>

          {uploadMessage ? (
            <p className={phase === "error" ? "admin-error" : phase === "done" ? "admin-success" : "admin-muted admin-small"} role="status">
              {uploadMessage}
            </p>
          ) : null}

          <button type="submit" className="button button--primary" disabled={phase === "signing" || phase === "uploading" || phase === "confirming"}>
            {phase === "signing" || phase === "uploading" || phase === "confirming" ? "Uploading…" : "Upload and process"}
          </button>
        </form>

        <div className="admin-list">
          <div className="admin-list-head">
            <h2 className="admin-card-title">Library</h2>
            <span className="admin-muted admin-small">{photos.length} {photos.length === 1 ? "photo" : "photos"} · auto-refreshing</span>
          </div>
          {refreshError ? <p className="admin-error" role="alert">{refreshError}</p> : null}
          {photos.length === 0 ? (
            <div className="admin-card admin-muted">No photos yet. Upload a RAF + rendered JPEG pair to start the pipeline.</div>
          ) : (
            photos.map((photo) => {
              const label = jobLabel(photo);
              return (
                <article className="admin-card admin-photo" key={photo.id}>
                  <div className="admin-thumb">
                    {photo.previewUrl || photo.previewOgUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={photo.previewUrl ?? photo.previewOgUrl ?? ""} alt="" loading="lazy" />
                    ) : (
                      <span>pending</span>
                    )}
                  </div>
                  <div className="admin-photo-main">
                    <div className="admin-photo-top">
                      <div>
                        <h3>{photo.title}</h3>
                        <p className="admin-muted admin-small">/{photo.slug}/ · {photo.originalFilename}</p>
                      </div>
                      <span className={`admin-status admin-status--${photo.isHidden ? "hidden" : label.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{label}</span>
                    </div>
                    {editingId === photo.id ? (
                      <form className="admin-form admin-edit-form" onSubmit={(event) => void saveEdit(event, photo)}>
                        <label className="admin-field">
                          <span>Title (internal; slug stays the same)</span>
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(event) => setEditTitle(event.target.value)}
                            maxLength={200}
                            required
                          />
                        </label>
                        <label className="admin-field">
                          <span>Caption / comments</span>
                          <textarea
                            value={editCaption}
                            onChange={(event) => setEditCaption(event.target.value)}
                            rows={3}
                            maxLength={5000}
                          />
                        </label>
                        <label className="admin-field">
                          <span>Location (shown as heading)</span>
                          <input
                            type="text"
                            value={editLocationLabel}
                            onChange={(event) => setEditLocationLabel(event.target.value)}
                            placeholder="e.g. Jersey City, New Jersey"
                            maxLength={200}
                          />
                        </label>
                        <fieldset className="admin-field admin-tag-field">
                          <legend>Tags</legend>
                          {tagList.length === 0 ? (
                            <p className="admin-muted admin-small">No tags yet. Add tags in the upload form above.</p>
                          ) : (
                            <div className="admin-tag-options">
                              {tagList.map((tag) => (
                                <label className="admin-tag-option" key={tag.id}>
                                  <input
                                    type="checkbox"
                                    checked={editTagIds.includes(tag.id)}
                                    onChange={() => toggleEditTagId(tag.id)}
                                  />
                                  <span>{tag.name}</span>
                                </label>
                              ))}
                            </div>
                          )}
                        </fieldset>
                        {editError ? <p className="admin-error admin-small" role="alert">{editError}</p> : null}
                        <div className="admin-actions">
                          <button
                            type="submit"
                            className="button button--primary button--small"
                            disabled={editSaving}
                          >
                            {editSaving ? "Saving…" : "Save changes"}
                          </button>
                          <button
                            type="button"
                            className="button button--secondary button--small"
                            onClick={cancelEdit}
                            disabled={editSaving}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        {photo.caption ? <p className="admin-caption">{photo.caption}</p> : null}
                        <p className="admin-muted admin-small">
                          {[photo.takenOn, photo.camera, photo.lens, photo.locationLabel].filter(Boolean).join(" · ") || "Metadata pending"}
                        </p>
                        {photo.tags.length > 0 ? (
                          <p className="admin-muted admin-small">Tags: {photo.tags.join(", ")}</p>
                        ) : null}
                        {photo.job && !photo.isPublic ? (
                          <p className="admin-muted admin-small">
                            Job: {photo.job.status}
                            {photo.job.attempts ? ` · attempt ${photo.job.attempts}/${photo.job.maxAttempts}` : ""}
                            {photo.job.resources.length ? ` · remaining: ${photo.job.resources.join(", ")}` : ""}
                          </p>
                        ) : null}
                        {photo.job?.error ? <p className="admin-error admin-small">{photo.job.error}</p> : null}
                        <div className="admin-actions">
                          <button
                            type="button"
                            className="button button--secondary button--small"
                            onClick={() => beginEdit(photo)}
                          >
                            Edit
                          </button>
                          {photo.isPublic ? (
                            <button
                              type="button"
                              className="button button--secondary button--small"
                              onClick={() => void toggleHidden(photo)}
                              disabled={pendingHiddenId === photo.id}
                            >
                              {pendingHiddenId === photo.id ? "Saving…" : photo.isHidden ? "Unhide" : "Hide"}
                            </button>
                          ) : null}
                        </div>
                      </>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
