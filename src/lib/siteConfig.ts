import {
  SHOP_WHATSAPP,
  SHOP_PHONE_DISPLAY,
  SHOP_TEL_LINK,
  GOOGLE_MAPS_DIRECTIONS_URL,
  GOOGLE_REVIEWS_URL,
  buildWhatsAppUrl,
} from '@/config/site';

export interface SiteConfig {
  email: string;
  phone: string;
  telLink: string;
  whatsappLink: string;
  whatsappNumber: string;
  address: string;
  mapsLink: string;
  reviewsLink: string;
  legalName: string;
  codAdvance: number;
  returnWindowDays: number;
  dispatchDays: string;
  deliveryDays: string;
  resendFromEmail: string;
  hours: string;
  instagram: string;
  freeShippingThreshold: number;
}

export const siteConfig: SiteConfig = {
  email: "thegirlscollections0@gmail.com",
  phone: SHOP_PHONE_DISPLAY,
  telLink: SHOP_TEL_LINK,
  whatsappLink: buildWhatsAppUrl(),
  whatsappNumber: SHOP_WHATSAPP,
  address:
    "North Hanuman Temple, 3, NAT Street, DV Gundappa Rd, Gandhi Bazaar, Basavanagudi, Bengaluru, Karnataka 560004",
  mapsLink: GOOGLE_MAPS_DIRECTIONS_URL,
  reviewsLink: GOOGLE_REVIEWS_URL,
  legalName: "The Girls Collections",
  codAdvance: 200,
  returnWindowDays: 7,
  dispatchDays: "1-2 business days",
  deliveryDays: "3-7 business days",
  resendFromEmail: "The Girls Collections <order@thegirlscollections.com>",
  hours: "Mon - Sat: 10:30 AM - 9:00 PM | Sun: 11:00 AM - 8:30 PM",
  instagram: "@thegirlscollections",
  freeShippingThreshold: 1999,
};

export default siteConfig;
