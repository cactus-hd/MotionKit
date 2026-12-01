export const EXPORT_PROFILES = [
  { id: 'reels', label: 'Reels / TikTok', description: '9:16 · 1080 × 1920 · 30 fps', ratio: '9:16', size: 1080, fps: 30 },
  { id: 'portrait', label: 'Portrait feed', description: '4:5 · 1080 × 1350 · 30 fps', ratio: '4:5', size: 1080, fps: 30 },
  { id: 'square', label: 'Square post', description: '1:1 · 1080 × 1080 · 30 fps', ratio: '1:1', size: 1080, fps: 30 },
  { id: 'landscape', label: 'YouTube / Wide', description: '16:9 · 1440 × 810 · 30 fps', ratio: '16:9', size: 1440, fps: 30 },
];

export function resolveExportProfile(profileId, current) {
  const profile = EXPORT_PROFILES.find(item => item.id === profileId);
  if (!profile || !current || typeof current !== 'object') return null;
  return {
    ratio: profile.ratio,
    exportSettings: {
      format: current.format,
      videoQuality: current.videoQuality,
      stillQuality: current.stillQuality,
      size: profile.size,
      fps: profile.fps,
      count: 'all',
    },
  };
}
