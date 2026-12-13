import { useRef, type ChangeEvent, type JSX } from 'react';
import {
  Briefcase,
  Camera,
  ExternalLink,
  Github,
  Globe,
  ImagePlus,
  Instagram,
  Mail,
  MapPin,
  Pencil,
  Youtube,
} from 'lucide-react';
import type { StudioProjectMeta } from '../../hub/types/project.types';
import {
  formatSocialDisplayUrl,
  formatStorageBytes,
  getCreatorInitials,
} from '../engine/profileSanitizer';
import type {
  CreatorAssetSnapshot,
  CreatorProfile,
  CreatorStorageStats,
  SocialPlatform,
} from '../types/profile.types';

interface CreatorHeroStageProps {
  profile: CreatorProfile;
  projects: StudioProjectMeta[];
  assets: CreatorAssetSnapshot;
  storageStats: CreatorStorageStats;
  isEditing: boolean;
  isUploadingImage: boolean;
  onOpenEditor: () => void;
  onQuickUploadImage: (kind: 'avatar' | 'cover', file: File) => void;
}

function renderSocialIcon(platform: SocialPlatform): JSX.Element {
  const cls = 'w-3.5 h-3.5 text-[#C5C9D4] shrink-0';
  switch (platform) {
    case 'instagram':
      return <Instagram className={cls} strokeWidth={1.75} aria-hidden="true" />;
    case 'youtube':
      return <Youtube className={cls} strokeWidth={1.75} aria-hidden="true" />;
    case 'github':
      return <Github className={cls} strokeWidth={1.75} aria-hidden="true" />;
    case 'email':
      return <Mail className={cls} strokeWidth={1.75} aria-hidden="true" />;
    case 'x':
      return <ExternalLink className={cls} strokeWidth={1.75} aria-hidden="true" />;
    default:
      return <Globe className={cls} strokeWidth={1.75} aria-hidden="true" />;
  }
}

export function CreatorHeroStage({
  profile,
  projects,
  assets,
  storageStats,
  isEditing,
  isUploadingImage,
  onOpenEditor,
  onQuickUploadImage,
}: CreatorHeroStageProps): JSX.Element {
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const photoCount = projects.filter((p) => p.kind === 'photo').length;
  const videoCount = projects.filter((p) => p.kind === 'video').length;
  const audioCount = projects.filter((p) => p.kind === 'audio').length;
  const slidesCount = projects.filter((p) => p.kind === 'slides').length;

  const breakdownParts = [
    `照片 ${photoCount}`,
    `影片 ${videoCount}`,
    `音訊 ${audioCount}`,
    ...(slidesCount > 0 ? [`簡報 ${slidesCount}`] : []),
  ];

  const handleFileChange = (kind: 'avatar' | 'cover') => (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onQuickUploadImage(kind, file);
  };

  return (
    <section aria-labelledby="creator-profile-name" className="relative">
      {/* Photo-reactive ambient darkroom halo (strictly capped <= 0.16 opacity per DESIGN.md) */}
      {profile.coverAmbientHex && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 inset-x-4 h-72 rounded-full blur-[96px] opacity-[0.15] transition-colors duration-500"
          style={{ backgroundColor: profile.coverAmbientHex }}
        />
      )}

      {/* Hidden quick-upload inputs */}
      <input
        ref={coverInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="sr-only"
        aria-label="選擇封面照片"
        onChange={handleFileChange('cover')}
      />
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="sr-only"
        aria-label="選擇個人頭像"
        onChange={handleFileChange('avatar')}
      />

      {/* Editorial Darkroom Cover Plate */}
      <div className="relative rounded-2xl overflow-hidden border border-white/14 bg-[#111319] studio-stage-shadow">
        <div className="relative h-44 sm:h-56 lg:h-64 w-full overflow-hidden">
          {profile.coverDataUrl ? (
            <>
              <img
                src={profile.coverDataUrl}
                alt={`${profile.displayName} 的個人封面`}
                className="w-full h-full object-cover"
              />
              {/* Bottom legibility vignette */}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0B0C10]/80 via-[#0B0C10]/15 to-transparent"
              />
            </>
          ) : (
            /* Monochrome darkroom viewfinder architectural backdrop (zero purple gradients) */
            <div
              aria-hidden="true"
              className="relative w-full h-full bg-[#101218] overflow-hidden"
            >
              {/* Subtle optical grid lines */}
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/[0.045]" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/[0.045]" />
              <div className="absolute inset-x-0 top-1/2 h-px bg-white/[0.045]" />

              {/* Leica-style darkroom frame corner reticles */}
              <span className="absolute top-5 left-5 w-4 h-4 border-t border-l border-white/25" />
              <span className="absolute top-5 right-5 w-4 h-4 border-t border-r border-white/25" />
              <span className="absolute bottom-5 left-5 w-4 h-4 border-b border-l border-white/25" />
              <span className="absolute bottom-5 right-5 w-4 h-4 border-b border-r border-white/25" />

              {/* Subtle centered aperture reticle */}
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-16 h-16 rounded-full border border-white/[0.08] flex items-center justify-center">
                  <div className="w-2 h-2 rounded-full border border-white/25" />
                </div>
              </div>
            </div>
          )}

          {/* Quick cover upload control */}
          <button
            type="button"
            disabled={isUploadingImage}
            onClick={() => coverInputRef.current?.click()}
            className="absolute top-3.5 right-3.5 min-h-[40px] px-3.5 rounded-full glass-bar text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 hover:bg-[#181A22]/75 transition-colors cursor-pointer disabled:opacity-50"
          >
            <ImagePlus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{profile.coverDataUrl ? '更換封面' : '上傳封面照片'}</span>
          </button>
        </div>

        {/* Lower Identity Content Surface (no nested bordered card!) */}
        <div className="relative px-5 sm:px-8 pb-6 sm:pb-8 bg-[#12141B]/95">
          {/* Avatar + Primary Edit Action Row */}
          <div className="flex items-end justify-between gap-4 -mt-11 sm:-mt-14 mb-4">
            <div className="relative shrink-0">
              <div className="w-[88px] h-[88px] sm:w-[108px] sm:h-[108px] rounded-2xl bg-[#161922] ring-4 ring-[#12141B] border border-white/22 overflow-hidden flex items-center justify-center shadow-[0_12px_32px_rgba(0,0,0,0.6)]">
                {profile.avatarDataUrl ? (
                  <img
                    src={profile.avatarDataUrl}
                    alt={`${profile.displayName} 的個人頭像`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F4F5F7] select-none"
                  >
                    {getCreatorInitials(profile.displayName)}
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={isUploadingImage}
                onClick={() => avatarInputRef.current?.click()}
                aria-label="更換個人頭像"
                title="更換個人頭像"
                className="absolute -bottom-1.5 -right-1.5 w-9 h-9 rounded-full bg-[#F4F5F7] text-[#0B0C10] border-2 border-[#12141B] flex items-center justify-center shadow-[0_6px_16px_rgba(0,0,0,0.55)] hover:bg-white active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
              >
                <Camera className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>

            <div className="pb-1">
              <button
                type="button"
                onClick={onOpenEditor}
                className={`min-h-[44px] px-4 sm:px-5 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                  isEditing
                    ? 'glass-capsule glass-capsule-active'
                    : 'btn-primary-ivory'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                <span>{isEditing ? '編輯中' : '編輯個人檔案'}</span>
              </button>
            </div>
          </div>

          {/* Creator Name, Handle & Meta */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1
                id="creator-profile-name"
                className="text-[24px] sm:text-[30px] font-semibold tracking-[-0.02em] leading-tight text-[#F4F5F7]"
              >
                {profile.displayName}
              </h1>
              {profile.handle && (
                <span className="text-sm font-medium text-[#A6ABB8]">
                  @{profile.handle}
                </span>
              )}
            </div>

            {(profile.roleTitle || profile.location) && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px] text-[#C5C9D4]">
                {profile.roleTitle && (
                  <span className="inline-flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-[#A6ABB8] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{profile.roleTitle}</span>
                  </span>
                )}
                {profile.location && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#A6ABB8] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{profile.location}</span>
                  </span>
                )}
              </div>
            )}

            {profile.bio && (
              <p className="text-[14px] sm:text-[15px] text-[#C5C9D4] leading-[1.65] max-w-[65ch] whitespace-pre-line">
                {profile.bio}
              </p>
            )}

            {/* Specialty Tags & Social Links */}
            {(profile.tags.length > 0 || profile.socialLinks.length > 0) && (
              <div className="pt-1 flex flex-col gap-3">
                {profile.tags.length > 0 && (
                  <ul aria-label="創作專長標籤" className="flex flex-wrap items-center gap-2">
                    {profile.tags.map((tag) => (
                      <li
                        key={tag}
                        className="px-3 py-1 rounded-full bg-white/[0.05] border border-white/12 text-xs font-medium text-[#C5C9D4]"
                      >
                        {tag}
                      </li>
                    ))}
                  </ul>
                )}

                {profile.socialLinks.length > 0 && (
                  <div aria-label="社群與個人連結" className="flex flex-wrap items-center gap-2">
                    {profile.socialLinks.map((link) => {
                      const isMail = link.platform === 'email';
                      return (
                        <a
                          key={link.id}
                          href={link.url}
                          target={isMail ? undefined : '_blank'}
                          rel={isMail ? undefined : 'noopener noreferrer'}
                          className="min-h-[36px] px-3 rounded-full glass-capsule inline-flex items-center gap-1.5 text-xs font-medium text-[#F4F5F7]"
                        >
                          {renderSocialIcon(link.platform)}
                          <span>{link.label}</span>
                          <span className="hidden sm:inline text-[#A6ABB8] max-w-[160px] truncate">
                            {formatSocialDisplayUrl(link)}
                          </span>
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Architectural Creation Instrumentation Strip (replaces generic KPI cards) */}
          <dl
            aria-label="本機創作統計"
            className="mt-7 pt-5 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-y-5 gap-x-6"
          >
            <div className="space-y-1">
              <dt className="text-xs font-medium text-[#A6ABB8]">本機作品</dt>
              <dd className="flex items-baseline gap-1.5">
                <span className="font-numeric text-xl font-semibold text-[#F4F5F7]">
                  {projects.length}
                </span>
                <span className="text-xs text-[#A6ABB8]">件</span>
              </dd>
              <p className="text-[11px] text-[#A6ABB8] truncate" title={breakdownParts.join(' / ')}>
                {breakdownParts.join(' · ')}
              </p>
            </div>

            <div className="space-y-1 sm:border-l sm:border-white/10 sm:pl-6">
              <dt className="text-xs font-medium text-[#A6ABB8]">去背貼圖</dt>
              <dd className="flex items-baseline gap-1.5">
                <span className="font-numeric text-xl font-semibold text-[#F4F5F7]">
                  {assets.stickers.length}
                </span>
                <span className="text-xs text-[#A6ABB8]">枚</span>
              </dd>
              <p className="text-[11px] text-[#A6ABB8]">可跨工作區貼上</p>
            </div>

            <div className="space-y-1 sm:border-l sm:border-white/10 sm:pl-6">
              <dt className="text-xs font-medium text-[#A6ABB8]">共享配樂</dt>
              <dd className="flex items-baseline gap-1.5">
                <span className="font-numeric text-xl font-semibold text-[#F4F5F7]">
                  {assets.audio.length}
                </span>
                <span className="text-xs text-[#A6ABB8]">首</span>
              </dd>
              <p className="text-[11px] text-[#A6ABB8]">供影片與簡報共用</p>
            </div>

            <div className="space-y-1 sm:border-l sm:border-white/10 sm:pl-6">
              <dt className="text-xs font-medium text-[#A6ABB8]">本機空間用量</dt>
              <dd className="flex items-baseline gap-1.5">
                <span className="font-numeric text-xl font-semibold text-[#F4F5F7]">
                  {storageStats.totalBytesUsed !== null
                    ? formatStorageBytes(storageStats.totalBytesUsed)
                    : '本機'}
                </span>
              </dd>
              <p className="text-[11px] text-[#A6ABB8]">
                {storageStats.quotaBytes !== null
                  ? `配額 ${formatStorageBytes(storageStats.quotaBytes)}`
                  : '純本機瀏覽器儲存'}
              </p>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}
