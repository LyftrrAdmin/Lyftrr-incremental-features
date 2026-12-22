'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { FeedsTopBar } from '@/components/feeds/FeedsTopBar';
import {
  createArticle,
  updateArticle,
  publishArticle,
  previewArticle,
  requestMediaUploadUrl,
  completeMediaUpload,
  checkMediaStatus,
  type PostView,
  FeedApiError,
  feedRuleMessage,
} from '@/lib/feed-api';

const SELECT_CLASS =
  'h-8 appearance-none rounded-[10px] border-0 bg-feeds-editor-select-bg pl-2 pr-6 font-outfit text-sm text-white outline-none cursor-pointer hover:bg-feeds-editor-select-bg/80 transition-colors';

const TOOL_BUTTON_CLASS =
  'flex h-6 w-6 shrink-0 items-center justify-center rounded text-feeds-editor-icon transition-colors hover:bg-elevated hover:text-white';

const TOOL_DROPDOWN_CLASS =
  'flex h-6 shrink-0 items-center gap-1 rounded px-1 text-feeds-editor-icon transition-colors hover:bg-elevated hover:text-white';

const TOOLBAR_DIVIDER_CLASS = 'h-6 w-px shrink-0 bg-feeds-editor-divider';

function ChevronDownIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden>
      <path
        d="M4 6.5 8 10.5 12 6.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MiniChevronDownIcon() {
  return (
    <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" aria-hidden>
      <path
        d="M3 4.5 6 7.5 9 4.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TinyCaretIcon() {
  return (
    <svg viewBox="0 0 8 8" className="h-2 w-2" fill="currentColor" aria-hidden>
      <path d="M1.2 2.6 4 5.4 6.8 2.6" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <circle cx="3" cy="4" r="1.1" />
      <circle cx="3" cy="8" r="1.1" />
      <circle cx="3" cy="12" r="1.1" />
      <path d="M6 3.3h8v1.3H6V3.3Zm0 4h8v1.3H6V7.3Zm0 4h8v1.3H6v-1.3Z" />
    </svg>
  );
}

function NumberListIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M2.4 2.8h1.2v2.6H2.4V2.8Zm0 4.6h1.8v1H3.1v.4h1.1v1H3.1v.5h1.2V11H2.4V7.4ZM6.2 3.3h8v1.3h-8V3.3Zm0 4h8v1.3h-8V7.3Zm0 4h8v1.3h-8v-1.3Z" />
    </svg>
  );
}

function ChecklistIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden>
      <path
        d="M2.2 4.2 3.5 5.5 5.8 2.8"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M2.2 10.2 3.5 11.5 5.8 8.8"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M7.5 4h6.5M7.5 10h6.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function AlignLeftIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M2 3h12v1.3H2V3Zm0 3h8v1.3H2V6Zm0 3h12v1.3H2V9Zm0 3h8v1.3H2v-1.3Z" />
    </svg>
  );
}

function AlignCenterIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M2 3h12v1.3H2V3Zm3 3h6v1.3H5V6Zm-3 3h12v1.3H2V9Zm3 3h6v1.3H5v-1.3Z" />
    </svg>
  );
}

function AlignRightIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M2 3h12v1.3H2V3Zm4 3h8v1.3H6V6Zm-4 3h12v1.3H2V9Zm4 3h8v1.3H6v-1.3Z" />
    </svg>
  );
}

function AlignJustifyIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M2 3h12v1.3H2V3Zm0 3h12v1.3H2V6Zm0 3h12v1.3H2V9Zm0 3h12v1.3H2v-1.3Z" />
    </svg>
  );
}

function DecreaseIndentIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M6.2 8 2.8 5.6v4.8L6.2 8Z" />
      <path d="M7.5 4h6.5v1.3H7.5V4Zm0 3.5h6.5v1.3H7.5V7.5Zm0 3.5h6.5V12.3H7.5V11Z" />
    </svg>
  );
}

function IncreaseIndentIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M2.8 8 6.2 5.6v4.8L2.8 8Z" />
      <path d="M7.5 4h6.5v1.3H7.5V4Zm0 3.5h6.5v1.3H7.5V7.5Zm0 3.5h6.5V12.3H7.5V11Z" />
    </svg>
  );
}

function ClearFormatIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden>
      <path
        d="M4.2 3.2h5.2c1.7 0 2.8 1 2.8 2.6 0 1.2-.6 2.1-1.6 2.5L13 12.8H11l-2.2-4H6.2v4H4.2V3.2Zm2 1.5v3h2.2c.9 0 1.4-.5 1.4-1.5s-.5-1.5-1.4-1.5H6.2Z"
        fill="currentColor"
      />
      <path d="M2.2 13.2 13.5 2.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg viewBox="0 0 22 13" className="h-[13px] w-[22px]" fill="none" aria-hidden>
      <path
        d="M8.2 8.2a3.6 3.6 0 0 0 5.1-.1l2-2a3.6 3.6 0 1 0-5.1-5.1L9.2 2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M13.8 4.8a3.6 3.6 0 0 0-5.1.1l-2 2a3.6 3.6 0 1 0 5.1 5.1L12.8 11"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ImageIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" aria-hidden>
      <rect x="3.2" y="4.2" width="17.6" height="15.6" rx="2.2" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="9" cy="9.2" r="1.5" fill="currentColor" />
      <path
        d="M3.8 16.8 8.2 12.6l3.2 2.8 3.4-3.6 5.2 5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const WHITELIST_COLORS = [
  { label: 'Teal', value: '#4ECDC4' },
  { label: 'White', value: '#FFFFFF' },
  { label: 'Grey', value: '#A1A1AA' },
  { label: 'Gold', value: '#F59E0B' },
  { label: 'Red', value: '#EF4444' },
  { label: 'Purple', value: '#A855F7' },
];

export function CreateArticlePage({ draftId }: { draftId?: string }) {
  const router = useRouter();

  const [articleId, setArticleId] = useState<string | null>(draftId ?? null);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [coverMediaId, setCoverMediaId] = useState<string | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [coverUploading, setCoverUploading] = useState(false);

  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewData, setPreviewData] = useState<PostView | null>(null);

  const [showColorPicker, setShowColorPicker] = useState(false);

  const editorRef = useRef<HTMLDivElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const inlineImageInputRef = useRef<HTMLInputElement>(null);
  const lastSavedContentRef = useRef<string>('');

  // Load existing draft if editing
  useEffect(() => {
    if (!draftId) return;
    const targetDraftId: string = draftId;
    let mounted = true;
    async function loadDraft(id: string) {
      try {
        const draft = await previewArticle(id);
        if (mounted && draft) {
          setTitle(draft.title || '');
          setSubtitle(draft.subtitle || '');
          if (draft.cover_url) setCoverPreview(draft.cover_url);
          if (editorRef.current && draft.body_html) {
            editorRef.current.innerHTML = draft.body_html;
            lastSavedContentRef.current = draft.body_html;
          }
        }
      } catch {
        // Fallback
      }
    }
    void loadDraft(targetDraftId);
    return () => {
      mounted = false;
    };
  }, [draftId]);

  // Execute formatting command on contentEditable editor
  const formatDoc = (cmd: string, val: string | undefined = undefined) => {
    // Colour/font as <span style="..."> (kept by the server allowlist) instead of legacy <font> tags.
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand(cmd, false, val);
    editorRef.current?.focus();
  };

  const handleParagraphStyle = (style: string) => {
    if (style === 'paragraph') formatDoc('formatBlock', '<p>');
    else if (['h1', 'h2', 'h3', 'h4'].includes(style)) {
      formatDoc('formatBlock', `<${style}>`);
    }
  };

  const handleFontFamily = (font: string) => {
    formatDoc('fontName', font);
  };

  const handleTextColor = (hex: string) => {
    formatDoc('foreColor', hex);
    setShowColorPicker(false);
  };

  const handleChecklist = () => {
    const selection = window.getSelection();
    if (!selection || !editorRef.current) return;
    const checklistHtml = `<ul data-type="taskList" class="lyftrr-checklist"><li data-checked="false"><label><input type="checkbox" /></label><span>Task item</span></li></ul>`;
    document.execCommand('insertHTML', false, checklistHtml);
  };

  const handleInsertLink = () => {
    const url = prompt('Enter a secure link URL (must start with https://):');
    if (!url) return;
    if (!url.startsWith('https://')) {
      alert('Links must use https://');
      return;
    }
    const selection = window.getSelection()?.toString() || url;
    const anchorHtml = `<a href="${url}" target="_blank" rel="noopener noreferrer nofollow" class="text-accent-cyan underline">${selection}</a>`;
    document.execCommand('insertHTML', false, anchorHtml);
  };

  const handleInsertButton = () => {
    const label = prompt('Enter CTA Button Text:', 'Get Started');
    if (!label) return;
    const url = prompt('Enter button destination URL (must start with https://):', 'https://');
    if (!url || !url.startsWith('https://')) {
      alert('Buttons must point to a valid https:// URL');
      return;
    }
    const buttonHtml = `<p><a class="lyftrr-button inline-block rounded-xl bg-accent-cyan px-5 py-2 font-outfit text-sm font-semibold text-base no-underline hover:opacity-90" href="${url}" target="_blank" rel="noopener noreferrer nofollow">${label}</a></p><p></p>`;
    document.execCommand('insertHTML', false, buttonHtml);
  };

  const handleInlineImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const uploadInfo = await requestMediaUploadUrl({
        content_type: file.type,
        size_bytes: file.size,
        purpose: 'article_inline',
      });

      await fetch(uploadInfo.upload_url, {
        method: 'PUT',
        headers: uploadInfo.headers,
        body: file,
      });

      await completeMediaUpload(uploadInfo.media_id);

      // Poll until ready
      let readyUrl: string | null = null;
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        const st = await checkMediaStatus(uploadInfo.media_id);
        if (st.status === 'ready' && st.url) {
          readyUrl = st.url;
          break;
        }
      }

      if (readyUrl) {
        const imgHtml = `<p><img src="${readyUrl}" alt="Uploaded image" class="my-4 max-h-[400px] rounded-xl object-cover" /></p><p></p>`;
        document.execCommand('insertHTML', false, imgHtml);
      } else {
        alert('Image processing timed out');
      }
    } catch {
      alert('Failed to upload image');
    } finally {
      if (inlineImageInputRef.current) inlineImageInputRef.current.value = '';
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setCoverUploading(true);
    setErrorMessage(null);
    try {
      const uploadInfo = await requestMediaUploadUrl({
        content_type: file.type,
        size_bytes: file.size,
        purpose: 'article_cover',
      });

      await fetch(uploadInfo.upload_url, {
        method: 'PUT',
        headers: uploadInfo.headers,
        body: file,
      });

      await completeMediaUpload(uploadInfo.media_id);

      let readyUrl: string | null = null;
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        const st = await checkMediaStatus(uploadInfo.media_id);
        if (st.status === 'ready' && st.url) {
          readyUrl = st.url;
          break;
        }
      }

      if (readyUrl) {
        setCoverMediaId(uploadInfo.media_id);
        setCoverPreview(readyUrl);
      } else {
        setErrorMessage('Cover image scan timed out. Please retry.');
      }
    } catch {
      setErrorMessage('Cover upload failed');
    } finally {
      setCoverUploading(false);
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  // Perform Save (POST first time, PATCH subsequent times)
  const performSave = useCallback(
    async (isManual = false) => {
      const bodyHtml = editorRef.current?.innerHTML.trim() || '';
      if (!title.trim() && !bodyHtml) return;

      // Don't duplicate PATCH if nothing changed
      const currentSignature = `${title}||${subtitle}||${bodyHtml}||${coverMediaId}`;
      if (!isManual && currentSignature === lastSavedContentRef.current) {
        return;
      }

      setSaveStatus('saving');
      setErrorMessage(null);

      const payload = {
        title: title.trim() || 'Untitled Draft',
        subtitle: subtitle.trim() || undefined,
        body_json: { type: 'doc', content: [] },
        body_html: bodyHtml,
        cover_media_id: coverMediaId || undefined,
      };

      try {
        if (!articleId) {
          // First save -> POST
          const created = await createArticle(payload);
          setArticleId(created.id);
          lastSavedContentRef.current = currentSignature;
          setSaveStatus('saved');
        } else {
          // Subsequent save -> PATCH
          await updateArticle(articleId, payload);
          lastSavedContentRef.current = currentSignature;
          setSaveStatus('saved');
        }
      } catch (err: unknown) {
        setSaveStatus('error');
        if (err instanceof FeedApiError) {
          if (feedRuleMessage(err)) {
            setErrorMessage(feedRuleMessage(err));
          } else if (err.status === 403) {
            setErrorMessage('Articles are available to verified Lifters.');
          } else {
            setErrorMessage(err.message);
          }
        }
      }
    },
    [articleId, title, subtitle, coverMediaId],
  );

  // Autosave interval every 20 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      void performSave(false);
    }, 20000);
    return () => clearInterval(timer);
  }, [performSave]);

  const handlePublish = async () => {
    const bodyHtml = editorRef.current?.innerHTML.trim() || '';
    if (!title.trim()) {
      setErrorMessage('Please provide an article title before publishing.');
      return;
    }
    if (!bodyHtml || bodyHtml === '<p></p>') {
      setErrorMessage('Please write some content before publishing.');
      return;
    }

    setPublishing(true);
    setErrorMessage(null);

    try {
      let targetId = articleId;
      if (!targetId) {
        // Save first
        const created = await createArticle({
          title: title.trim(),
          subtitle: subtitle.trim() || undefined,
          body_json: { type: 'doc', content: [] },
          body_html: bodyHtml,
          cover_media_id: coverMediaId || undefined,
        });
        targetId = created.id;
        setArticleId(created.id);
      } else {
        // Update draft
        await updateArticle(targetId, {
          title: title.trim(),
          subtitle: subtitle.trim() || undefined,
          body_html: bodyHtml,
          cover_media_id: coverMediaId || undefined,
        });
      }

      // Publish
      const published = await publishArticle(targetId);
      router.push(`/feeds/articles/${published.slug || published.id}`);
    } catch (err: unknown) {
      if (feedRuleMessage(err)) {
        setErrorMessage(feedRuleMessage(err));
      } else if (err instanceof FeedApiError && err.status === 403) {
        setErrorMessage('Articles are available to verified Lifters.');
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to publish article');
      }
    } finally {
      setPublishing(false);
    }
  };

  const handlePreview = async () => {
    const bodyHtml = editorRef.current?.innerHTML.trim() || '';
    setPreviewData({
      id: articleId || 'preview-id',
      kind: 'article',
      status: 'draft',
      title: title || 'Untitled Article',
      subtitle: subtitle || null,
      slug: 'preview',
      body: '',
      body_html: bodyHtml,
      excerpt: null,
      cover_url: coverPreview,
      read_time_minutes: Math.max(1, Math.ceil(bodyHtml.split(/\s+/).length / 200)),
      published_at: new Date().toISOString(),
      scheduled_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      author: {
        id: 'me',
        name: 'You',
        avatar_url: '/images/myra-smith-avatar.png',
        headline: 'Author',
      },
      tags: [],
      media: [],
      poll: null,
      counts: { likes: 0, comments: 0, shares: 0, bookmarks: 0 },
      viewer: { liked: false, bookmarked: false, is_author: true },
    });
    setPreviewOpen(true);
  };

  return (
    <div className="min-h-screen w-full bg-dash-header-bg font-outfit">
      <FeedsTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        {/* Header */}
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">
              {draftId ? 'Edit Article' : 'Create Article'}
            </h1>
            <span className="text-xs text-text-secondary">
              {saveStatus === 'saving'
                ? 'Saving…'
                : saveStatus === 'saved'
                  ? '✓ Saved'
                  : saveStatus === 'error'
                    ? '⚠️ Error saving'
                    : ''}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handlePreview}
              className="dash-edit-btn-gradient-border flex h-[44px] items-center justify-center rounded-[10px] px-5 font-outfit text-[16px] text-dash-view-profile-text transition-colors hover:text-white"
            >
              Preview
            </button>
            <button
              type="button"
              disabled={publishing}
              onClick={handlePublish}
              className="flex h-[44px] items-center justify-center rounded-[10px] bg-auth-btn px-6 font-outfit text-[16px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {publishing ? 'Publishing…' : 'Publish'}
            </button>
          </div>
        </header>

        {errorMessage && (
          <div className="mb-4 rounded-xl border border-accent-red/30 bg-accent-red/10 p-3 text-sm text-accent-red">
            {errorMessage}
          </div>
        )}

        {/* Editor Outer Container */}
        <section
          aria-label="Article editor"
          className="overflow-hidden rounded-[24px] border-[0.5px] border-feeds-editor-shell-border bg-dash-panel-bg shadow-2xl"
        >
          {/* Sticky Toolbar */}
          <div className="sticky top-[73px] z-30 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-feeds-editor-shell-border bg-dash-calendar-bg px-4 py-3">
            {/* Paragraph Styles Dropdown */}
            <div className="relative">
              <select
                className={`${SELECT_CLASS} w-[115px]`}
                onChange={(e) => handleParagraphStyle(e.target.value)}
                defaultValue="paragraph"
                aria-label="Text style"
              >
                <option value="paragraph">Paragraph</option>
                <option value="h1">Heading 1</option>
                <option value="h2">Heading 2</option>
                <option value="h3">Heading 3</option>
                <option value="h4">Heading 4</option>
              </select>
              <span className="pointer-events-none absolute right-2 top-2 text-white">
                <ChevronDownIcon />
              </span>
            </div>

            <span className={TOOLBAR_DIVIDER_CLASS} aria-hidden />

            {/* Font Family Dropdown */}
            <div className="relative">
              <select
                className={`${SELECT_CLASS} w-[95px]`}
                onChange={(e) => handleFontFamily(e.target.value)}
                defaultValue="Arial"
                aria-label="Font family"
              >
                <option value="Arial">Arial</option>
                <option value="Outfit">Outfit</option>
                <option value="Inter">Inter</option>
                <option value="Helvetica">Helvetica</option>
                <option value="Georgia">Georgia</option>
                <option value="Times New Roman">Times</option>
                <option value="Courier New">Courier</option>
              </select>
              <span className="pointer-events-none absolute right-2 top-2 text-white">
                <ChevronDownIcon />
              </span>
            </div>

            {/* Format Toggles */}
            <div className="flex items-center gap-2" aria-label="Text format">
              <button
                type="button"
                onClick={() => formatDoc('bold')}
                className={`${TOOL_BUTTON_CLASS} font-bold`}
                aria-label="Bold"
              >
                B
              </button>
              <button
                type="button"
                onClick={() => formatDoc('italic')}
                className={`${TOOL_BUTTON_CLASS} italic`}
                aria-label="Italic"
              >
                I
              </button>
              <button
                type="button"
                onClick={() => formatDoc('underline')}
                className={`${TOOL_BUTTON_CLASS} underline`}
                aria-label="Underline"
              >
                U
              </button>
              <button
                type="button"
                onClick={() => formatDoc('strikeThrough')}
                className={`${TOOL_BUTTON_CLASS} line-through`}
                aria-label="Strikethrough"
              >
                S
              </button>

              {/* Text Color Swatch & Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowColorPicker(!showColorPicker)}
                  className="flex h-6 shrink-0 items-center gap-1 rounded px-1 text-feeds-editor-icon hover:bg-elevated"
                  aria-label="Text color"
                >
                  <span className="h-3.5 w-3.5 shrink-0 rounded-[3px] bg-feeds-editor-swatch" />
                  <MiniChevronDownIcon />
                </button>
                {showColorPicker && (
                  <div className="absolute left-0 top-full mt-1 z-40 flex w-36 flex-col gap-1 rounded-lg border border-dash-panel-border bg-dash-panel-bg p-2 shadow-xl">
                    {WHITELIST_COLORS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => handleTextColor(c.value)}
                        className="flex items-center gap-2 rounded px-2 py-1 text-xs text-text-secondary hover:bg-elevated hover:text-white"
                      >
                        <span className="h-3 w-3 rounded-full" style={{ backgroundColor: c.value }} />
                        <span>{c.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <span className={TOOLBAR_DIVIDER_CLASS} aria-hidden />

            {/* Lists & Checklists */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => formatDoc('insertUnorderedList')}
                className={TOOL_DROPDOWN_CLASS}
                aria-label="Bulleted list"
              >
                <ListIcon />
                <TinyCaretIcon />
              </button>
              <button
                type="button"
                onClick={() => formatDoc('insertOrderedList')}
                className={TOOL_DROPDOWN_CLASS}
                aria-label="Numbered list"
              >
                <NumberListIcon />
                <TinyCaretIcon />
              </button>
              <button
                type="button"
                onClick={handleChecklist}
                className={TOOL_DROPDOWN_CLASS}
                aria-label="Checklist"
              >
                <ChecklistIcon />
                <TinyCaretIcon />
              </button>
            </div>

            <span className={TOOLBAR_DIVIDER_CLASS} aria-hidden />

            {/* Alignment */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => formatDoc('justifyLeft')}
                className={TOOL_BUTTON_CLASS}
                aria-label="Align left"
              >
                <AlignLeftIcon />
              </button>
              <button
                type="button"
                onClick={() => formatDoc('justifyCenter')}
                className={TOOL_BUTTON_CLASS}
                aria-label="Align center"
              >
                <AlignCenterIcon />
              </button>
              <button
                type="button"
                onClick={() => formatDoc('justifyRight')}
                className={TOOL_BUTTON_CLASS}
                aria-label="Align right"
              >
                <AlignRightIcon />
              </button>
              <button
                type="button"
                onClick={() => formatDoc('justifyFull')}
                className={TOOL_BUTTON_CLASS}
                aria-label="Justify"
              >
                <AlignJustifyIcon />
              </button>
            </div>

            {/* Indent / Line spacing / Clear */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => formatDoc('outdent')}
                className={TOOL_BUTTON_CLASS}
                aria-label="Decrease indent"
              >
                <DecreaseIndentIcon />
              </button>
              <button
                type="button"
                onClick={() => formatDoc('indent')}
                className={TOOL_BUTTON_CLASS}
                aria-label="Increase indent"
              >
                <IncreaseIndentIcon />
              </button>
              <button
                type="button"
                onClick={() => formatDoc('removeFormat')}
                className={TOOL_BUTTON_CLASS}
                aria-label="Clear formatting"
              >
                <ClearFormatIcon />
              </button>
            </div>

            <span className={TOOLBAR_DIVIDER_CLASS} aria-hidden />

            {/* Links & Inline Images */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleInsertLink}
                className={TOOL_BUTTON_CLASS}
                aria-label="Insert link"
              >
                <LinkIcon />
              </button>
              <button
                type="button"
                onClick={() => inlineImageInputRef.current?.click()}
                className={TOOL_BUTTON_CLASS}
                aria-label="Insert image"
              >
                <ImageIcon />
              </button>
              <input
                ref={inlineImageInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleInlineImageUpload}
              />
            </div>

            {/* Button Dropdown Block */}
            <div className="relative ml-auto">
              <button
                type="button"
                onClick={handleInsertButton}
                className="flex h-8 items-center gap-1.5 rounded-[10px] bg-feeds-editor-select-bg px-3 font-outfit text-sm text-white hover:bg-feeds-editor-select-bg/80 transition-colors"
              >
                <span>Button</span>
                <ChevronDownIcon />
              </button>
            </div>

            {/* More Options Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => formatDoc('formatBlock', '<blockquote>')}
                className="flex h-8 items-center gap-1.5 rounded-[10px] bg-feeds-editor-select-bg px-3 font-outfit text-sm text-white hover:bg-feeds-editor-select-bg/80 transition-colors"
              >
                <span>Quote</span>
              </button>
            </div>
          </div>

          {/* Article Cover Upload Area */}
          <div className="border-b border-feeds-editor-shell-border bg-dash-card-bg/50 px-6 py-4 sm:px-10">
            {coverPreview ? (
              <div className="relative h-48 w-full max-w-md overflow-hidden rounded-xl border border-dash-panel-border">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={coverPreview} alt="Cover preview" className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    setCoverPreview(null);
                    setCoverMediaId(null);
                  }}
                  className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/80 text-white text-xs hover:bg-accent-red"
                >
                  ✕
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleCoverUpload}
                />
                <button
                  type="button"
                  disabled={coverUploading}
                  onClick={() => coverInputRef.current?.click()}
                  className="rounded-xl border border-dash-panel-border bg-auth-input px-4 py-2 font-outfit text-xs font-medium text-text-secondary hover:text-white transition-colors disabled:opacity-50"
                >
                  {coverUploading ? 'Uploading cover…' : '📷 Add Cover Image'}
                </button>
                <span className="text-xs text-text-muted">
                  JPEG, PNG, WebP up to 5 MB. Required for article card thumbnail.
                </span>
              </div>
            )}
          </div>

          {/* Article Fields */}
          <div className="px-6 py-8 sm:px-10">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => void performSave(false)}
              className="w-full bg-transparent font-outfit text-3xl font-bold text-white outline-none placeholder:text-feeds-editor-placeholder sm:text-[42px]"
              placeholder="Title of your article..."
              aria-label="Article title"
            />
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              onBlur={() => void performSave(false)}
              className="mt-3 w-full bg-transparent font-outfit text-lg text-text-secondary outline-none placeholder:text-feeds-editor-placeholder"
              placeholder="Add a subtitle (optional)"
              aria-label="Article subtitle"
            />
            <div className="mt-8 border-t border-feeds-divider" />

            {/* Formatted Editable Canvas */}
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              onBlur={() => void performSave(false)}
              className="mt-8 min-h-[400px] w-full font-outfit text-[16px] leading-relaxed text-auth-text outline-none empty:before:text-feeds-editor-placeholder empty:before:content-['Start_writing_your_article....'] [&_h1]:text-3xl [&_h1]:font-bold [&_h1]:text-white [&_h1]:mt-6 [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:text-white [&_h2]:mt-6 [&_h3]:text-xl [&_h3]:font-medium [&_h3]:text-white [&_h3]:mt-4 [&_p]:mt-3 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-5 [&_blockquote]:border-l-2 [&_blockquote]:border-accent-cyan [&_blockquote]:pl-4 [&_blockquote]:italic"
              aria-label="Article body"
            />
          </div>
        </section>
      </main>

      {/* Preview Modal */}
      {previewOpen && previewData && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md overflow-y-auto"
          role="presentation"
          onClick={() => setPreviewOpen(false)}
        >
          <div
            className="relative max-h-[90vh] w-full max-w-[860px] overflow-y-auto rounded-[24px] border border-dash-panel-border bg-dash-header-bg p-8 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="preview-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-divider pb-4 mb-6">
              <h2 id="preview-title" className="text-xl font-bold text-white">
                Article Preview
              </h2>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-elevated text-text-secondary hover:text-white"
              >
                ✕
              </button>
            </div>

            {previewData.cover_url && (
              <div className="mb-6 h-[320px] w-full overflow-hidden rounded-[16px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewData.cover_url}
                  alt="Cover"
                  className="h-full w-full object-cover"
                />
              </div>
            )}

            <h1 className="text-3xl font-bold text-white">{previewData.title}</h1>
            {previewData.subtitle && (
              <p className="mt-2 text-lg text-text-secondary">{previewData.subtitle}</p>
            )}

            <div
              className="prose prose-invert max-w-none mt-8 text-feeds-meta-text"
              dangerouslySetInnerHTML={{ __html: previewData.body_html || '' }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
