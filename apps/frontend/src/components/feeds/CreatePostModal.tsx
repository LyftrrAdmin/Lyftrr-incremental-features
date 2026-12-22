'use client';

import { useState, useRef, useEffect } from 'react';
import {
  createPost,
  requestMediaUploadUrl,
  completeMediaUpload,
  checkMediaStatus,
  type PostView,
  FeedApiError,
} from '@/lib/feed-api';

interface UploadingImage {
  id?: string;
  file: File;
  previewUrl: string;
  status: 'uploading' | 'processing' | 'ready' | 'error';
  error?: string;
}

export function CreatePostModal({
  open,
  onClose,
  onPostCreated,
}: {
  open: boolean;
  onClose: () => void;
  onPostCreated?: (newPost: PostView) => void;
}) {
  const [body, setBody] = useState('');
  const [images, setImages] = useState<UploadingImage[]>([]);
  const [showPoll, setShowPoll] = useState(false);
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollEndDate, setPollEndDate] = useState<string>('');
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduledAt, setScheduledAt] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    if (images.length + files.length > 4) {
      setServerError('Maximum 4 images allowed per post.');
      return;
    }

    setServerError(null);

    for (const file of files) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setServerError('Only JPEG, PNG, and WebP images are allowed.');
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        setServerError('File too large — max 5 MB per image.');
        continue;
      }

      const previewUrl = URL.createObjectURL(file);
      const newImage: UploadingImage = {
        file,
        previewUrl,
        status: 'uploading',
      };

      setImages((prev) => [...prev, newImage]);

      // Upload flow
      void (async () => {
        try {
          const uploadInfo = await requestMediaUploadUrl({
            content_type: file.type,
            size_bytes: file.size,
            purpose: 'post',
          });

          // Direct PUT to storage
          const putRes = await fetch(uploadInfo.upload_url, {
            method: uploadInfo.method || 'PUT',
            headers: uploadInfo.headers,
            body: file,
          });

          if (!putRes.ok) {
            throw new Error('Upload to storage failed');
          }

          // Complete upload
          await completeMediaUpload(uploadInfo.media_id);

          setImages((prev) =>
            prev.map((img) =>
              img.previewUrl === previewUrl
                ? { ...img, id: uploadInfo.media_id, status: 'processing' }
                : img,
            ),
          );

          // Poll media status until ready or rejected
          let attempts = 0;
          let failedAttempts = 0;
          const pollInterval = setInterval(async () => {
            attempts++;
            try {
              const statusRes = await checkMediaStatus(uploadInfo.media_id);
              if (statusRes.status === 'ready') {
                clearInterval(pollInterval);
                setImages((prev) =>
                  prev.map((img) =>
                    img.previewUrl === previewUrl ? { ...img, status: 'ready' } : img,
                  ),
                );
              } else if (statusRes.status === 'rejected') {
                clearInterval(pollInterval);
                setImages((prev) =>
                  prev.map((img) =>
                    img.previewUrl === previewUrl
                      ? { ...img, status: 'error', error: 'Image rejected by scanner' }
                      : img,
                  ),
                );
              } else if (attempts > 30) {
                clearInterval(pollInterval);
                setImages((prev) =>
                  prev.map((img) =>
                    img.previewUrl === previewUrl
                      ? { ...img, status: 'error', error: 'Processing timed out' }
                      : img,
                  ),
                );
              }
            } catch {
              failedAttempts++;
              if (failedAttempts >= 3) {
                clearInterval(pollInterval);
                setImages((prev) =>
                  prev.map((img) =>
                    img.previewUrl === previewUrl
                      ? { ...img, status: 'error', error: 'Failed to check media status' }
                      : img,
                  ),
                );
              }
            }
          }, 1500);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Upload failed';
          setImages((prev) =>
            prev.map((img) =>
              img.previewUrl === previewUrl ? { ...img, status: 'error', error: msg } : img,
            ),
          );
        }
      })();
    }

    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeImage = (previewUrl: string) => {
    setImages((prev) => prev.filter((img) => img.previewUrl !== previewUrl));
  };

  const addPollOption = () => {
    if (pollOptions.length < 4) {
      setPollOptions([...pollOptions, '']);
    }
  };

  const removePollOption = (idx: number) => {
    if (pollOptions.length > 2) {
      setPollOptions(pollOptions.filter((_, i) => i !== idx));
    }
  };

  const handleSubmit = async (saveAsDraft = false) => {
    const trimmedBody = body.trim();
    if (!trimmedBody && images.length === 0 && !showPoll) {
      setServerError('Please add text, an image, or a poll.');
      return;
    }

    // Check images ready
    const hasPendingImages = images.some(
      (img) => img.status === 'uploading' || img.status === 'processing',
    );
    if (hasPendingImages) {
      setServerError('Please wait for images to finish uploading.');
      return;
    }

    const readyMediaIds = images
      .filter((img) => img.status === 'ready' && img.id)
      .map((img) => img.id as string);

    let pollPayload = undefined;
    if (showPoll) {
      const validOptions = pollOptions.map((o) => o.trim()).filter(Boolean);
      if (validOptions.length < 2) {
        setServerError('Poll must have at least 2 non-empty options.');
        return;
      }
      pollPayload = {
        options: validOptions,
        ends_at: pollEndDate ? new Date(pollEndDate).toISOString() : undefined,
      };
    }

    let scheduleIso = undefined;
    if (showSchedule && scheduledAt) {
      const scheduledDate = new Date(scheduledAt);
      if (isNaN(scheduledDate.getTime()) || scheduledDate.getTime() < Date.now() + 60 * 1000) {
        setServerError('Schedule time must be at least 1 minute in the future.');
        return;
      }
      scheduleIso = scheduledDate.toISOString();
    }

    setSubmitting(true);
    setServerError(null);

    try {
      const newPost = await createPost({
        body: trimmedBody,
        media_ids: readyMediaIds.length ? readyMediaIds : undefined,
        poll: pollPayload,
        scheduled_at: scheduleIso,
        save_as_draft: saveAsDraft,
      });

      onPostCreated?.(newPost);
      onClose();
    } catch (err: unknown) {
      if (err instanceof FeedApiError) {
        if (err.status === 429) {
          setServerError(
            err.retryAfter
              ? `You're posting too fast. Try again in ${err.retryAfter} seconds.`
              : 'Rate limit reached. Please try again later.',
          );
        } else if (err.status === 503 || err.code === 'uploads_not_configured') {
          setServerError('Image uploads are currently unavailable.');
        } else if (err.code === 'invalid_schedule_time') {
          setServerError('Schedule time must be in the future (at least 1 minute from now).');
        } else if (err.code === 'invalid_media') {
          setServerError('One or more attached media files are invalid.');
        } else if (err.code === 'too_many_images') {
          setServerError('Maximum 4 images allowed per post.');
        } else if (err.code === 'duplicate_poll_options') {
          setServerError('Poll options must be unique.');
        } else if (err.code === 'invalid_poll_end') {
          setServerError('Poll end date must be in the future.');
        } else if (err.code === 'media_not_ready') {
          setServerError('Media is still processing. Please wait a moment.');
        } else if (err.code === 'duplicate_content') {
          setServerError('Duplicate content: You recently published an identical post.');
        } else if (err.code === 'hourly_post_limit') {
          setServerError('Hourly post limit reached. Please try again next hour.');
        } else if (err.code === 'feed_restricted') {
          setServerError('Your posting is currently restricted for violating community guidelines.');
        } else if (err.code === 'blocked_link') {
          setServerError('This post links to a website that is not allowed (shortened or blocked link).');
        } else if (err.code === 'too_many_links') {
          setServerError('Too many links. Please keep it to 3 links or fewer.');
        } else if (err.code === 'links_not_allowed') {
          setServerError('You cannot add links to posts right now.');
        } else if (err.code === 'new_account_links_blocked') {
          setServerError('Links are available once your account is a few days old. Please post without links for now.');
        } else if (err.code === 'new_account_post_limit') {
          setServerError('New accounts can publish a limited number of posts per day. Please try again tomorrow.');
        } else if (err.code === 'empty_post') {
          setServerError('Post cannot be empty.');
        } else {
          setServerError(err.message || 'Failed to create post.');
        }
      } else {
        setServerError(err instanceof Error ? err.message : 'Failed to create post.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[806px] rounded-[32px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-2xl sm:p-8 font-outfit"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-post-title"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="mb-5 flex items-center justify-between">
          <h2 id="create-post-title" className="font-outfit text-2xl font-semibold text-auth-text">
            Create post
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-[27px] w-[27px] items-center justify-center rounded-full bg-feeds-comment-border text-feeds-tool-text transition-colors hover:text-white"
          >
            ✕
          </button>
        </div>

        {/* Textarea container */}
        <div className="overflow-hidden rounded-[15px] border-2 border-feeds-editor-border bg-auth-input">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, 3000))}
            className="h-[160px] w-full resize-none bg-transparent px-[18px] pt-[21px] font-outfit text-sm text-white outline-none placeholder:text-auth-placeholder"
            placeholder="What's on your mind?"
            aria-label="What's on your mind?"
          />

          {/* Image Previews */}
          {images.length > 0 && (
            <div className="flex flex-wrap gap-3 px-4 pb-3">
              {images.map((img) => (
                <div
                  key={img.previewUrl}
                  className="relative h-20 w-20 overflow-hidden rounded-lg border border-dash-panel-border bg-black/40"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.previewUrl} alt="" className="h-full w-full object-cover" />
                  {img.status !== 'ready' && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-xs text-white">
                      {img.status === 'uploading' && 'Uploading…'}
                      {img.status === 'processing' && 'Scanning…'}
                      {img.status === 'error' && 'Error'}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => removeImage(img.previewUrl)}
                    className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/80 text-white text-xs hover:bg-accent-red"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Poll Editor Section */}
          {showPoll && (
            <div className="mx-4 mb-4 rounded-xl border border-dash-panel-border bg-dash-card-bg p-4 flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-white">
                <span>Poll Options (2-4)</span>
                <button
                  type="button"
                  onClick={() => setShowPoll(false)}
                  className="text-text-secondary hover:text-white"
                >
                  ✕ Remove Poll
                </button>
              </div>
              {pollOptions.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={80}
                    placeholder={`Option ${idx + 1}`}
                    value={opt}
                    onChange={(e) => {
                      const updated = [...pollOptions];
                      updated[idx] = e.target.value;
                      setPollOptions(updated);
                    }}
                    className="flex-1 rounded-lg border border-dash-panel-border bg-auth-input px-3 py-1.5 text-xs text-white outline-none focus:border-accent-cyan"
                  />
                  {pollOptions.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removePollOption(idx)}
                      className="text-xs text-text-secondary hover:text-accent-red px-1"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
              {pollOptions.length < 4 && (
                <button
                  type="button"
                  onClick={addPollOption}
                  className="self-start text-xs brand-gradient-text hover:underline"
                >
                  + Add Option
                </button>
              )}
              <div className="mt-1 flex items-center gap-2">
                <label className="text-xs text-text-secondary">End Date (optional):</label>
                <input
                  type="datetime-local"
                  value={pollEndDate}
                  onChange={(e) => setPollEndDate(e.target.value)}
                  className="rounded-lg border border-dash-panel-border bg-auth-input px-2 py-1 text-xs text-white outline-none"
                />
              </div>
            </div>
          )}

          {/* Schedule Picker Section */}
          {showSchedule && (
            <div className="mx-4 mb-4 rounded-xl border border-dash-panel-border bg-dash-card-bg p-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="text-xs text-text-secondary">Publish on:</span>
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="rounded-lg border border-dash-panel-border bg-auth-input px-3 py-1.5 text-xs text-white outline-none focus:border-accent-cyan"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowSchedule(false);
                  setScheduledAt('');
                }}
                className="text-xs text-text-secondary hover:text-white"
              >
                ✕ Cancel
              </button>
            </div>
          )}

          <div className="border-t-[0.3px] border-feeds-editor-border" />

          {/* Bottom Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-5">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleImageSelect}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 font-outfit text-sm text-feeds-tool-text transition-colors hover:text-white"
              >
                <span>📷</span>
                <span>Photo</span>
              </button>

              <button
                type="button"
                disabled
                title="Coming soon"
                className="flex items-center gap-1.5 font-outfit text-sm text-feeds-tool-text/40 cursor-not-allowed"
              >
                <span>🎥</span>
                <span>Video</span>
              </button>

              <button
                type="button"
                onClick={() => setShowPoll(!showPoll)}
                className={`flex items-center gap-1.5 font-outfit text-sm transition-colors ${
                  showPoll ? 'text-accent-cyan font-semibold' : 'text-feeds-tool-text hover:text-white'
                }`}
              >
                <span>📊</span>
                <span>Poll</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSchedule(!showSchedule)}
                className={`flex items-center gap-1.5 font-outfit text-sm transition-colors ${
                  showSchedule
                    ? 'text-accent-cyan font-semibold'
                    : 'text-feeds-tool-text hover:text-white'
                }`}
              >
                <span>🗓️</span>
                <span>Schedule</span>
              </button>
            </div>

            <div className="flex items-center gap-4">
              <span className="text-xs text-text-secondary">
                {3000 - body.length}
              </span>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmit(true)}
                className="font-outfit text-sm text-feeds-tool-text hover:text-white transition-colors disabled:opacity-50"
              >
                Save as Draft
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmit(false)}
                className="flex h-8 items-center justify-center rounded-[10px] bg-white px-5 font-outfit text-sm font-medium text-dash-panel-bg transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {submitting
                  ? 'Saving…'
                  : showSchedule && scheduledAt
                    ? 'Schedule'
                    : 'Post'}
              </button>
            </div>
          </div>
        </div>

        {serverError && (
          <p className="mt-3 rounded-lg bg-accent-red/10 border border-accent-red/30 p-2.5 text-xs text-accent-red">
            {serverError}
          </p>
        )}
      </div>
    </div>
  );
}
