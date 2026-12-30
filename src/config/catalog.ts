export interface ColorOption {
  id: string;
  nameBn: string;
  hex: string;
  price: number;
}

export interface StickerOption {
  id: string;
  nameBn: string;
  slogan: string;
  bg: string;
  accent: string;
  price: number;
}

export interface HornOption {
  id: string;
  nameBn: string;
  price: number;
}

export interface RoofOption {
  id: 'classic' | 'curved' | 'vip' | 'canopy';
  nameBn: string;
  price: number;
}

export interface LedOption {
  id: string;
  nameBn: string;
  hex: string;
  mode: 'solid' | 'pulse' | 'rainbow' | 'off';
  price: number;
}

export const BODY_COLORS: ColorOption[] = [
  { id: 'body_yellow', nameBn: 'সোনালি হলুদ', hex: '#ffcb1f', price: 0 },
  { id: 'body_green', nameBn: 'সিএনজি সবুজ', hex: '#148f48', price: 400 },
  { id: 'body_red', nameBn: 'ঢাকা লাল', hex: '#d92836', price: 500 },
  { id: 'body_blue', nameBn: 'রয়েল নীল', hex: '#1d6ce0', price: 500 },
  { id: 'body_pink', nameBn: 'রিকশা গোলাপি', hex: '#e83d92', price: 700 },
  { id: 'body_teal', nameBn: 'পদ্মা টিল', hex: '#0e9aa7', price: 600 },
  { id: 'body_orange', nameBn: 'গেরুয়া কমলা', hex: '#f47216', price: 650 },
  { id: 'body_white', nameBn: 'মুক্তা সাদা', hex: '#eef2f5', price: 800 },
];

export const ROOF_COLORS: ColorOption[] = [
  { id: 'roof_green', nameBn: 'সবুজ হুড', hex: '#0f6e3c', price: 0 },
  { id: 'roof_black', nameBn: 'কালো হুড', hex: '#1f2326', price: 250 },
  { id: 'roof_red', nameBn: 'লাল হুড', hex: '#b91c1c', price: 350 },
  { id: 'roof_yellow', nameBn: 'হলুদ হুড', hex: '#eab308', price: 350 },
  { id: 'roof_purple', nameBn: 'বেগুনি হুড', hex: '#7e22ce', price: 450 },
  { id: 'roof_cyan', nameBn: 'সায়ান হুড', hex: '#0891b2', price: 450 },
];

export const ROOF_STYLES: RoofOption[] = [
  { id: 'classic', nameBn: 'ক্লাসিক অটো', price: 0 },
  { id: 'curved', nameBn: 'কার্ভড ডোম', price: 600 },
  { id: 'vip', nameBn: 'ভিআইপি ক্যারিয়ার', price: 1200 },
  { id: 'canopy', nameBn: 'রঙিন শামিয়ানা', price: 900 },
];

export const STICKER_OPTIONS: StickerOption[] = [
  {
    id: 'stk_default',
    nameBn: 'মামার রাস্তা আর্ট',
    slogan: 'হর্ন দিন • জায়গা ছাড়ুন',
    bg: '#006a4e',
    accent: '#ffcb1f',
    price: 0,
  },
  {
    id: 'stk_bdflag',
    nameBn: 'বাংলাদেশ পতাকা',
    slogan: 'সাবধানে চলুন • জীবন মূল্যবান',
    bg: '#006a4e',
    accent: '#f42a41',
    price: 500,
  },
  {
    id: 'stk_biryani',
    nameBn: 'হাজীর বিরিয়ানি অ্যাড',
    slogan: 'গরম বিরিয়ানি মাত্র ১৫০৳',
    bg: '#9a1b2f',
    accent: '#ffd84d',
    price: 750,
  },
  {
    id: 'stk_lotus',
    nameBn: 'শাপলা রিকশা আর্ট',
    slogan: 'আল্লাহ সর্বশক্তিমান',
    bg: '#163f6b',
    accent: '#ff4fa3',
    price: 900,
  },
  {
    id: 'stk_boss',
    nameBn: 'মামা বস এডিশন',
    slogan: 'রাস্তা কি আপনার মামার?',
    bg: '#18181b',
    accent: '#2ee6ff',
    price: 1200,
  },
  {
    id: 'stk_tea',
    nameBn: 'টং চা স্পেশাল',
    slogan: 'মালাই চা • ২৪ ঘণ্টা খোলা',
    bg: '#7c2d12',
    accent: '#fcd34d',
    price: 650,
  },
];

export const LED_OPTIONS: LedOption[] = [
  { id: 'led_pink', nameBn: 'নিয়ন গোলাপি', hex: '#ff3fa4', mode: 'solid', price: 0 },
  { id: 'led_cyan', nameBn: 'সায়ান গ্লো', hex: '#2ee6ff', mode: 'solid', price: 300 },
  { id: 'led_green', nameBn: 'সবুজ পালস', hex: '#4ade80', mode: 'pulse', price: 450 },
  { id: 'led_gold', nameBn: 'সোনালি পালস', hex: '#ffcb1f', mode: 'pulse', price: 500 },
  { id: 'led_rainbow', nameBn: 'মাল্টিকালার আরজিবি', hex: '#ff3fa4', mode: 'rainbow', price: 1100 },
  { id: 'led_off', nameBn: 'বন্ধ', hex: '#333333', mode: 'off', price: 0 },
];

export const HORN_OPTIONS: HornOption[] = [
  { id: 'horn_classic', nameBn: 'ক্লাসিক অটো পিপ-পিপ', price: 0 },
  { id: 'horn_air', nameBn: 'হাইড্রোলিক এয়ার হর্ন', price: 600 },
  { id: 'horn_melody', nameBn: 'মেলোডি হর্ন', price: 900 },
  { id: 'horn_truck', nameBn: 'মামা ট্রাক হর্ন', price: 1400 },
];

export const UPGRADE_DEFS = [
  { key: 'engine' as const, nameBn: 'ইঞ্জিন মোটর', descBn: 'সর্বোচ্চ গতি ও ত্বরণ বাড়ায়', baseCost: 500, stepCost: 650, max: 5 },
  { key: 'battery' as const, nameBn: 'ব্যাটারি প্যাক', descBn: 'বেশি চার্জ ও ধীরে খরচ হয়', baseCost: 450, stepCost: 600, max: 5 },
  { key: 'handling' as const, nameBn: 'স্টিয়ারিং ও সাসপেনশন', descBn: 'মসৃণ টার্ন ও ভালো ব্রেকিং', baseCost: 400, stepCost: 550, max: 5 },
  { key: 'nitro' as const, nameBn: 'টান (নাইট্রো) ক্যাপাসিটর', descBn: 'দ্রুত রিচার্জ ও শক্তিশালী বুস্ট', baseCost: 550, stepCost: 700, max: 5 },
];

export function getUpgradeCost(key: keyof typeof UPGRADE_MAP, level: number): number {
  const def = UPGRADE_MAP[key];
  return def.baseCost + (level - 1) * def.stepCost;
}

const UPGRADE_MAP = {
  engine: UPGRADE_DEFS[0],
  battery: UPGRADE_DEFS[1],
  handling: UPGRADE_DEFS[2],
  nitro: UPGRADE_DEFS[3],
};

export const DEFAULT_PLATE_OPTIONS = [
  'ঢাকা মেট্রো-অ ১৪-২৫২৬',
  'মামার গাড়ি-৭৮৬',
  'ঢাকা-ট ১১-৯৯০১',
  'অটো বস-৪২০',
  'বাংলাদেশ-০১',
];
