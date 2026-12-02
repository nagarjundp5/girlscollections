export const SHOP_WHATSAPP = '917483848505';
export const SHOP_PHONE_DISPLAY = '74838 48505';
export const SHOP_TEL_LINK = `+${SHOP_WHATSAPP}`;

// TODO: Paste your exact Google Review link (e.g. https://search.google.com/local/reviews?placeid=XXXX or https://g.page/r/XXXX/review)
export const GOOGLE_REVIEWS_URL =
  process.env.NEXT_PUBLIC_GOOGLE_REVIEWS_URL ||
  'https://search.google.com/local/reviews?placeid=ChIJ_REPLACE_WITH_PLACEID';

// TODO: Paste your exact shop Google Maps share link or lat,lng
export const GOOGLE_MAPS_DIRECTIONS_URL =
  process.env.NEXT_PUBLIC_GOOGLE_MAPS_DIRECTIONS_URL ||
  'https://www.google.com/maps/dir/?api=1&destination=North+Hanuman+Temple%2C+3%2C+NAT+Street%2C+DV+Gundappa+Rd%2C+Gandhi+Bazaar%2C+Basavanagudi%2C+Bengaluru%2C+Karnataka+560004';

export const CLOUDINARY_CLOUD_NAME = 'dpmvmnnlg';
export const CLOUDINARY_KIDS_HERO_VIDEO_PATH = 'v1796215627/Untitled_video_1_ceyp7y';

export function buildWhatsAppUrl(message?: string): string {
  if (!message) return `https://wa.me/${SHOP_WHATSAPP}`;
  return `https://wa.me/${SHOP_WHATSAPP}?text=${encodeURIComponent(message)}`;
}
