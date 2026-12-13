import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type JSX,
  type KeyboardEvent,
} from 'react';
import {
  Check,
  ImagePlus,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { processProfileImageFile } from '../engine/imageProcessor';
import {
  getCreatorInitials,
  getSocialPlatformMeta,
  MAX_BIO_LENGTH,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_HANDLE_LENGTH,
  MAX_LOCATION_LENGTH,
  MAX_ROLE_TITLE_LENGTH,
  MAX_SOCIAL_LINKS,
  MAX_TAG_LENGTH,
  MAX_TAGS_COUNT,
  normalizeSocialUrl,
  sanitizeCreatorProfile,
  sanitizeHandle,
  sanitizeTags,
  SOCIAL_PLATFORM_OPTIONS,
} from '../engine/profileSanitizer';
import type {
  CreatorProfile,
  ProfileSocialLink,
  SocialPlatform,
} from '../types/profile.types';

interface ProfileEditDrawerProps {
  profile: CreatorProfile;
  isSaving: boolean;
  onDraftPreviewChange: (draft: CreatorProfile) => void;
  onSave: (draft: CreatorProfile) => Promise<void>;
  onReset: () => Promise<void>;
  onClose: () => void;
}

function isImeComposing(e: KeyboardEvent): boolean {
  return e.nativeEvent.isComposing || e.keyCode === 229;
}

export function ProfileEditDrawer({
  profile,
  isSaving,
  onDraftPreviewChange,
  onSave,
  onReset,
  onClose,
}: ProfileEditDrawerProps): JSX.Element {
  const [draft, setDraft] = useState<CreatorProfile>(profile);
  const [tagInput, setTagInput] = useState('');
  const [newLinkPlatform, setNewLinkPlatform] = useState<SocialPlatform>('website');
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [processingKind, setProcessingKind] = useState<'avatar' | 'cover' | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  // Sync live preview back to CreatorProfilePage whenever draft changes
  useEffect(() => {
    onDraftPreviewChange(
      sanitizeCreatorProfile({
        ...draft,
        // Preserve displayName visibly even while user clears input momentarily
        displayName: draft.displayName.trim() ? draft.displayName : profile.displayName,
      }),
    );
  }, [draft, onDraftPreviewChange, profile.displayName]);

  // Escape to close (IME-safe)
  useEffect(() => {
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleImageUpload =
    (kind: 'avatar' | 'cover') => async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      setImageError(null);
      setProcessingKind(kind);
      const result = await processProfileImageFile(file, kind);
      setProcessingKind(null);

      if (!result.ok) {
        setImageError(result.error.message);
        return;
      }

      if (kind === 'avatar') {
        setDraft((prev) => ({
          ...prev,
          avatarDataUrl: result.value.dataUrl,
        }));
      } else {
        setDraft((prev) => ({
          ...prev,
          coverDataUrl: result.value.dataUrl,
          coverAmbientHex: result.value.ambientHex,
        }));
      }
    };

  const handleAddTag = () => {
    const cleaned = tagInput.trim().replace(/^#+/, '').slice(0, MAX_TAG_LENGTH);
    if (!cleaned) return;
    setDraft((prev) => ({
      ...prev,
      tags: sanitizeTags([...prev.tags, cleaned]),
    }));
    setTagInput('');
  };

  const handleTagKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (isImeComposing(e)) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddTag();
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setDraft((prev) => ({
      ...prev,
      tags: prev.tags.filter((t) => t !== tagToRemove),
    }));
  };

  const handleAddSocialLink = () => {
    setLinkError(null);
    if (draft.socialLinks.length >= MAX_SOCIAL_LINKS) {
      setLinkError(`最多可新增 ${MAX_SOCIAL_LINKS} 個連結。`);
      return;
    }

    const { valid, normalizedUrl } = normalizeSocialUrl(newLinkPlatform, newLinkUrl);
    if (!valid) {
      setLinkError(
        newLinkPlatform === 'email'
          ? '請輸入有效的 Email 信箱（例如 hello@example.com）。'
          : '請輸入有效網址（例如 https://your-site.com）。',
      );
      return;
    }

    const defaultLabel = getSocialPlatformMeta(newLinkPlatform).label;
    const nextLink: ProfileSocialLink = {
      id: `link_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      platform: newLinkPlatform,
      label: newLinkLabel.trim().slice(0, 24) || defaultLabel,
      url: normalizedUrl,
    };

    setDraft((prev) => ({
      ...prev,
      socialLinks: [...prev.socialLinks, nextLink],
    }));
    setNewLinkLabel('');
    setNewLinkUrl('');
  };

  const handleLinkKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (isImeComposing(e)) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddSocialLink();
    }
  };

  const handleRemoveSocialLink = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      socialLinks: prev.socialLinks.filter((l) => l.id !== id),
    }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanedDraft = sanitizeCreatorProfile({
      ...draft,
      handle: sanitizeHandle(draft.handle),
      tags: sanitizeTags(draft.tags),
    });
    await onSave(cleanedDraft);
  };

  const handleConfirmReset = async () => {
    setConfirmingReset(false);
    await onReset();
  };

  const selectedPlatformMeta = getSocialPlatformMeta(newLinkPlatform);

  return (
    <>
      {/* Mobile/tablet backdrop scrim (desktop keeps left profile live & interactive) */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-30 bg-[#050609]/68 backdrop-blur-xs lg:hidden animate-backdrop-in"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-editor-title"
        className="fixed inset-x-0 bottom-0 top-14 lg:top-0 lg:left-auto lg:w-[416px] z-40 flex flex-col bg-[#111319]/96 backdrop-blur-2xl border-t lg:border-t-0 lg:border-l border-white/15 rounded-t-3xl lg:rounded-none shadow-[0_-18px_48px_rgba(0,0,0,0.72)] lg:shadow-[-20px_0_60px_rgba(0,0,0,0.72)] animate-sheet-up lg:animate-panel-in"
      >
        {/* Drawer Header */}
        <div className="px-5 h-16 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2
              id="profile-editor-title"
              className="text-[15px] font-semibold text-[#F4F5F7]"
            >
              編輯個人檔案
            </h2>
            <p className="text-[11px] text-[#A6ABB8]">所有設定僅儲存於本機裝置</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉個人檔案編輯器"
            className="w-10 h-10 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-[#F4F5F7] cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Hidden file inputs */}
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          className="sr-only"
          aria-label="上傳個人頭像"
          onChange={handleImageUpload('avatar')}
        />
        <input
          ref={coverInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          className="sr-only"
          aria-label="上傳封面照片"
          onChange={handleImageUpload('cover')}
        />

        {/* Scrollable Form Content */}
        <form
          id="creator-profile-edit-form"
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto studio-scroll px-5 py-5 space-y-6"
        >
          {/* Media: Avatar & Cover */}
          <div className="space-y-4">
            <h3 className="text-xs font-semibold text-[#F4F5F7]">頭像與封面影像</h3>

            {imageError && (
              <div
                role="alert"
                className="rounded-xl bg-[#EF4444]/12 border border-[#EF4444]/35 px-3.5 py-2.5 text-xs text-[#FECACA]"
              >
                {imageError}
              </div>
            )}

            {/* Avatar control */}
            <div className="flex items-center gap-3.5">
              <div className="w-14 h-14 rounded-xl bg-[#171A22] border border-white/16 overflow-hidden flex items-center justify-center shrink-0">
                {draft.avatarDataUrl ? (
                  <img
                    src={draft.avatarDataUrl}
                    alt="頭像預覽"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-base font-semibold text-[#F4F5F7]">
                    {getCreatorInitials(draft.displayName)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={processingKind !== null}
                  onClick={() => avatarInputRef.current?.click()}
                  className="min-h-[38px] px-3.5 rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {processingKind === 'avatar' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span>{draft.avatarDataUrl ? '更換頭像' : '上傳頭像'}</span>
                </button>
                {draft.avatarDataUrl && (
                  <button
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, avatarDataUrl: null }))}
                    className="min-h-[38px] px-3 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-[#C5C9D4] hover:text-[#EF4444] hover:border-[#EF4444]/40 transition-colors cursor-pointer"
                  >
                    移除
                  </button>
                )}
              </div>
            </div>

            {/* Cover control */}
            <div className="space-y-2">
              <div className="relative h-24 rounded-xl bg-[#0D0F14] border border-white/12 overflow-hidden flex items-center justify-center">
                {draft.coverDataUrl ? (
                  <img
                    src={draft.coverDataUrl}
                    alt="封面預覽"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-xs text-[#A6ABB8]">尚未設定封面照片</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={processingKind !== null}
                  onClick={() => coverInputRef.current?.click()}
                  className="min-h-[38px] px-3.5 rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {processingKind === 'cover' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span>{draft.coverDataUrl ? '更換封面' : '上傳封面'}</span>
                </button>
                {draft.coverDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        coverDataUrl: null,
                        coverAmbientHex: null,
                      }))
                    }
                    className="min-h-[38px] px-3 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-[#C5C9D4] hover:text-[#EF4444] hover:border-[#EF4444]/40 transition-colors cursor-pointer"
                  >
                    移除封面
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Basic Info */}
          <div className="pt-5 border-t border-white/10 space-y-4">
            <h3 className="text-xs font-semibold text-[#F4F5F7]">基本資料</h3>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="profile-display-name" className="font-medium text-[#C5C9D4]">
                  顯示名稱
                </label>
                <span className="font-numeric text-[11px] text-[#A6ABB8]">
                  {draft.displayName.length}/{MAX_DISPLAY_NAME_LENGTH}
                </span>
              </div>
              <input
                id="profile-display-name"
                type="text"
                required
                maxLength={MAX_DISPLAY_NAME_LENGTH}
                value={draft.displayName}
                onChange={(e) => setDraft((prev) => ({ ...prev, displayName: e.target.value }))}
                placeholder="例如：林子軒 / Studio Lin"
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#161922] border border-white/14 text-sm text-[#F4F5F7] placeholder:text-[#A6ABB8]/70 focus:border-white/35 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-handle" className="block text-xs font-medium text-[#C5C9D4]">
                創作者代號
              </label>
              <div className="flex items-center rounded-xl bg-[#161922] border border-white/14 focus-within:border-white/35 overflow-hidden">
                <span className="pl-3.5 pr-1 text-sm text-[#A6ABB8] select-none">@</span>
                <input
                  id="profile-handle"
                  type="text"
                  maxLength={MAX_HANDLE_LENGTH}
                  value={draft.handle}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, handle: sanitizeHandle(e.target.value) }))
                  }
                  placeholder="ca_creator"
                  className="w-full min-h-[42px] pr-3.5 bg-transparent text-sm text-[#F4F5F7] placeholder:text-[#A6ABB8]/70 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="profile-role" className="block text-xs font-medium text-[#C5C9D4]">
                  職稱／創作定位
                </label>
                <input
                  id="profile-role"
                  type="text"
                  maxLength={MAX_ROLE_TITLE_LENGTH}
                  value={draft.roleTitle}
                  onChange={(e) => setDraft((prev) => ({ ...prev, roleTitle: e.target.value }))}
                  placeholder="例如：影像導演與調色師"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#161922] border border-white/14 text-sm text-[#F4F5F7] placeholder:text-[#A6ABB8]/70 focus:border-white/35 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-location"
                  className="block text-xs font-medium text-[#C5C9D4]"
                >
                  所在地
                </label>
                <input
                  id="profile-location"
                  type="text"
                  maxLength={MAX_LOCATION_LENGTH}
                  value={draft.location}
                  onChange={(e) => setDraft((prev) => ({ ...prev, location: e.target.value }))}
                  placeholder="例如：台北, 台灣"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#161922] border border-white/14 text-sm text-[#F4F5F7] placeholder:text-[#A6ABB8]/70 focus:border-white/35 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="profile-bio" className="font-medium text-[#C5C9D4]">
                  個人簡介
                </label>
                <span className="font-numeric text-[11px] text-[#A6ABB8]">
                  {draft.bio.length}/{MAX_BIO_LENGTH}
                </span>
              </div>
              <textarea
                id="profile-bio"
                rows={3}
                maxLength={MAX_BIO_LENGTH}
                value={draft.bio}
                onChange={(e) => setDraft((prev) => ({ ...prev, bio: e.target.value }))}
                placeholder="介紹你的創作風格、常用器材或近期專注主題…"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#161922] border border-white/14 text-sm text-[#F4F5F7] placeholder:text-[#A6ABB8]/70 leading-relaxed resize-none focus:border-white/35 focus:outline-none"
              />
            </div>
          </div>

          {/* Specialty Tags */}
          <div className="pt-5 border-t border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#F4F5F7]">創作專長標籤</h3>
              <span className="font-numeric text-[11px] text-[#A6ABB8]">
                {draft.tags.length}/{MAX_TAGS_COUNT}
              </span>
            </div>

            {draft.tags.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {draft.tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full bg-white/[0.06] border border-white/14 text-xs text-[#F4F5F7]"
                  >
                    <span>{tag}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tag)}
                      aria-label={`移除標籤 ${tag}`}
                      className="w-5 h-5 rounded-full hover:bg-white/14 flex items-center justify-center text-[#A6ABB8] hover:text-[#F4F5F7] cursor-pointer"
                    >
                      <X className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {draft.tags.length < MAX_TAGS_COUNT && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={MAX_TAG_LENGTH}
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={handleTagKeyDown}
                  placeholder="輸入標籤後按 Enter（如：底片調色）"
                  aria-label="新增創作專長標籤"
                  className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-[#161922] border border-white/14 text-xs text-[#F4F5F7] placeholder:text-[#A6ABB8]/70 focus:border-white/35 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddTag}
                  disabled={!tagInput.trim()}
                  className="min-h-[40px] px-3.5 rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                  <span>新增</span>
                </button>
              </div>
            )}
          </div>

          {/* Social Links */}
          <div className="pt-5 border-t border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#F4F5F7]">社群與個人連結</h3>
              <span className="font-numeric text-[11px] text-[#A6ABB8]">
                {draft.socialLinks.length}/{MAX_SOCIAL_LINKS}
              </span>
            </div>

            {draft.socialLinks.length > 0 && (
              <ul className="space-y-2">
                {draft.socialLinks.map((link) => (
                  <li
                    key={link.id}
                    className="px-3 py-2 rounded-xl bg-[#161922] border border-white/12 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#F4F5F7] truncate">{link.label}</p>
                      <p className="text-[11px] text-[#A6ABB8] truncate">{link.url}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveSocialLink(link.id)}
                      aria-label={`刪除連結 ${link.label}`}
                      className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-[#A6ABB8] hover:text-[#EF4444] shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {draft.socialLinks.length < MAX_SOCIAL_LINKS && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="選擇連結平台"
                    value={newLinkPlatform}
                    onChange={(e) => {
                      setNewLinkPlatform(e.target.value as SocialPlatform);
                      setLinkError(null);
                    }}
                    className="min-h-[40px] px-3 rounded-xl bg-[#161922] border border-white/14 text-xs text-[#F4F5F7] focus:border-white/35 focus:outline-none"
                  >
                    {SOCIAL_PLATFORM_OPTIONS.map((opt) => (
                      <option key={opt.platform} value={opt.platform} className="bg-[#13151B]">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    maxLength={24}
                    value={newLinkLabel}
                    onChange={(e) => setNewLinkLabel(e.target.value)}
                    placeholder={`名稱（預設 ${selectedPlatformMeta.label}）`}
                    aria-label="連結顯示名稱"
                    className="min-h-[40px] px-3 rounded-xl bg-[#161922] border border-white/14 text-xs text-[#F4F5F7] placeholder:text-[#A6ABB8]/70 focus:border-white/35 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newLinkUrl}
                    onChange={(e) => {
                      setNewLinkUrl(e.target.value);
                      if (linkError) setLinkError(null);
                    }}
                    onKeyDown={handleLinkKeyDown}
                    placeholder={selectedPlatformMeta.placeholder}
                    aria-label="連結網址或信箱"
                    className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-[#161922] border border-white/14 text-xs text-[#F4F5F7] placeholder:text-[#A6ABB8]/70 focus:border-white/35 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddSocialLink}
                    disabled={!newLinkUrl.trim()}
                    className="min-h-[40px] px-3.5 rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                    <span>加入</span>
                  </button>
                </div>
                {linkError && (
                  <p role="alert" className="text-xs text-[#FCA5A5]">
                    {linkError}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Reset section with two-step guard */}
          <div className="pt-5 border-t border-white/10">
            {!confirmingReset ? (
              <button
                type="button"
                onClick={() => setConfirmingReset(true)}
                className="min-h-[38px] px-3 rounded-xl text-xs text-[#A6ABB8] hover:text-[#EF4444] hover:bg-[#EF4444]/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>重設為預設個人檔案</span>
              </button>
            ) : (
              <div className="rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 p-3.5 space-y-2.5">
                <p className="text-xs text-[#FECACA] leading-relaxed">
                  確定將個人頭像、封面、簡介與社群連結恢復預設？本機創作專案與素材不會受到影響。
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmingReset(false)}
                    className="min-h-[36px] px-3 rounded-lg glass-capsule text-xs font-medium text-[#F4F5F7] cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmReset()}
                    className="min-h-[36px] px-3 rounded-lg bg-[#EF4444] hover:bg-[#DC2626] text-xs font-semibold text-white cursor-pointer"
                  >
                    確認重設
                  </button>
                </div>
              </div>
            )}
          </div>
        </form>

        {/* Sticky Footer Actions */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-[#111319] flex items-center justify-end gap-2.5 shrink-0 safe-bottom">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] cursor-pointer"
          >
            取消
          </button>
          <button
            type="submit"
            form="creator-profile-edit-form"
            disabled={isSaving || !draft.displayName.trim()}
            className="min-h-[44px] px-5 rounded-full btn-primary-ivory text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />
            )}
            <span>儲存個人檔案</span>
          </button>
        </div>
      </aside>
    </>
  );
}
