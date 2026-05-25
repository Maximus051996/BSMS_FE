/* ===========================================
   Festival Calendar — COSMETICS / BEAUTY STORE
   Only cosmetic, beauty, skincare and grooming
   product spikes per festival. No food / sweets.
   =========================================== */

export interface Festival {
  id: string;
  name: string;
  /** ISO date YYYY-MM-DD */
  date: string;
  type:
    | 'Hindu'
    | 'Muslim'
    | 'Christian'
    | 'Sikh'
    | 'National'
    | 'Regional'
    | 'Other';
  /** Cosmetic / beauty categories that typically see demand */
  categories: string[];
  /** Specific cosmetic products people typically buy */
  products: string[];
  /** Short description focused on beauty/cosmetic angle */
  description: string;
}

export const FESTIVALS: Festival[] = [
  // ─────────── 2026 ───────────
  {
    id: 'pongal-2026',
    name: 'Pongal / Makar Sankranti',
    date: '2026-01-14',
    type: 'Hindu',
    categories: ['Skin Care', 'Hair Care', 'Bindi & Sindoor'],
    products: [
      'Coconut hair oil',
      'Sandalwood face pack',
      'Turmeric face wash',
      'Bindi packs',
      'Kumkum',
      'Herbal soap',
    ],
    description:
      'Traditional South Indian harvest festival — women apply oil baths, wear flowers and use traditional skincare.',
  },
  {
    id: 'mahashivratri-2026',
    name: 'Maha Shivratri',
    date: '2026-02-15',
    type: 'Hindu',
    categories: ['Bindi & Sindoor', 'Hair Care', 'Skin Care'],
    products: ['Vibhuti / sacred ash', 'Sandal tilak', 'Rose water', 'Hair oil'],
    description:
      'Devotional festival — demand for traditional toiletries and pooja-related cosmetic items.',
  },
  {
    id: 'valentines-2026',
    name: "Valentine's Day",
    date: '2026-02-14',
    type: 'Other',
    categories: [
      'Lipstick',
      'Perfumes & Deodorants',
      'Nail Care',
      'Gift Sets',
      'Skin Care',
    ],
    products: [
      'Red lipstick',
      'Lip gloss',
      'Perfume gift sets',
      'Body mist',
      'Nail polish',
      'Face mask sheets',
      'Mini cosmetic kits',
      'Skincare gift hampers',
    ],
    description:
      "Major spike in lipsticks (especially reds), perfumes, nail polish and gift hampers.",
  },
  {
    id: 'holi-2026',
    name: 'Holi',
    date: '2026-03-04',
    type: 'Hindu',
    categories: [
      'Hair Care',
      'Skin Care',
      'Body Care',
      'Sunscreen',
      'Cleansing',
    ],
    products: [
      'Pre-Holi hair oil (heavy)',
      'Coconut oil',
      'Amla oil',
      'Body lotion',
      'Petroleum jelly',
      'Sunscreen SPF 30+',
      'Cold cream',
      'Anti-dandruff shampoo',
      'Deep cleanser face wash',
      'Nail polish remover',
      'Body wash',
    ],
    description:
      'Huge pre-Holi spike in protective oils, body lotion, sunscreen and cleansers. Post-Holi spike for shampoo and face wash.',
  },
  {
    id: 'eid-ul-fitr-2026',
    name: 'Eid-ul-Fitr',
    date: '2026-03-21',
    type: 'Muslim',
    categories: [
      'Perfumes & Deodorants',
      'Lipstick',
      'Foundation',
      'Eye Makeup',
      'Hair Care',
      'Mehndi',
    ],
    products: [
      'Attar / Itar perfume',
      'Branded perfumes',
      'Mehndi cones',
      'Henna powder',
      'Lipstick',
      'Foundation',
      'Kohl / surma',
      'Eyeliner',
      'Hair serum',
      'Hair gel for men',
      'After-shave',
    ],
    description:
      'Major demand for attar, mehndi, makeup and grooming products for Eid celebrations and family visits.',
  },
  {
    id: 'good-friday-2026',
    name: 'Good Friday',
    date: '2026-04-03',
    type: 'Christian',
    categories: [],
    products: [],
    description: 'Christian observance — no significant cosmetic demand.',
  },
  {
    id: 'baisakhi-2026',
    name: 'Baisakhi',
    date: '2026-04-13',
    type: 'Sikh',
    categories: ['Hair Care', 'Skin Care', 'Bindi & Sindoor'],
    products: ['Hair oil', 'Bindi', 'Talcum powder', 'Body cream'],
    description: 'Punjabi harvest festival — modest demand for traditional grooming items.',
  },
  {
    id: 'eid-ul-adha-2026',
    name: 'Eid-ul-Adha',
    date: '2026-05-27',
    type: 'Muslim',
    categories: ['Perfumes & Deodorants', 'Mehndi', 'Lipstick'],
    products: ['Attar', 'Perfume', 'Mehndi cones', 'Lipstick', 'Kohl'],
    description: 'Festival of sacrifice — demand for perfumes, mehndi and makeup.',
  },
  {
    id: 'raksha-bandhan-2026',
    name: 'Raksha Bandhan',
    date: '2026-08-28',
    type: 'Hindu',
    categories: ['Gift Sets', 'Perfumes & Deodorants', 'Nail Care', 'Lipstick'],
    products: [
      'Perfume gift sets',
      'Nail polish kits',
      'Lipstick sets',
      'Compact powder sets',
      'Mini makeup hampers',
      'Body mist',
    ],
    description:
      'Sisters often gift cosmetic hampers; brothers reciprocate with perfume / grooming sets.',
  },
  {
    id: 'janmashtami-2026',
    name: 'Janmashtami',
    date: '2026-09-04',
    type: 'Hindu',
    categories: ['Bindi & Sindoor', 'Skin Care'],
    products: ['Bindi packs', 'Sandalwood paste', 'Kumkum', 'Rose water'],
    description: 'Devotional festival — demand for traditional cosmetic items.',
  },
  {
    id: 'ganesh-chaturthi-2026',
    name: 'Ganesh Chaturthi',
    date: '2026-09-15',
    type: 'Hindu',
    categories: ['Bindi & Sindoor', 'Skin Care'],
    products: ['Bindi', 'Sindoor', 'Sandal paste', 'Rose water'],
    description:
      'Demand for traditional pooja-related cosmetic items.',
  },
  {
    id: 'onam-2026',
    name: 'Onam',
    date: '2026-08-26',
    type: 'Regional',
    categories: ['Hair Care', 'Skin Care', 'Bindi & Sindoor'],
    products: [
      'Coconut hair oil',
      'Sandalwood face pack',
      'Bindi',
      'Talcum powder',
      'Herbal soap',
    ],
    description:
      'Kerala harvest festival — traditional South Indian beauty rituals (oil baths, sandal, herbal soaps).',
  },
  {
    id: 'navratri-2026',
    name: 'Navratri',
    date: '2026-10-11',
    type: 'Hindu',
    categories: [
      'Bindi & Sindoor',
      'Lipstick',
      'Foundation',
      'Eye Makeup',
      'Nail Care',
      'Hair Care',
    ],
    products: [
      'Bindi packs',
      'Kumkum',
      'Lipstick',
      'Foundation',
      'Compact powder',
      'Eyeliner',
      'Kajal',
      'Nail polish',
      'Hair accessories',
      'Hair spray',
      'Setting spray',
      'Fairness cream',
    ],
    description:
      'Nine nights of garba / dance — major demand for full-face makeup, bindis, and traditional accessories.',
  },
  {
    id: 'dussehra-2026',
    name: 'Dussehra / Vijayadashami',
    date: '2026-10-20',
    type: 'Hindu',
    categories: ['Lipstick', 'Foundation', 'Bindi & Sindoor'],
    products: ['Lipstick', 'Bindi', 'Compact', 'Kajal', 'Nail polish'],
    description: 'Triumph festival — moderate makeup demand.',
  },
  {
    id: 'karva-chauth-2026',
    name: 'Karva Chauth',
    date: '2026-10-29',
    type: 'Hindu',
    categories: [
      'Lipstick',
      'Foundation',
      'Eye Makeup',
      'Mehndi',
      'Bindi & Sindoor',
      'Nail Care',
      'Skin Care',
    ],
    products: [
      'Sindoor',
      'Bindi packs',
      'Mehndi cones (premium)',
      'Lipstick (red / maroon)',
      'Foundation',
      'Compact powder',
      'Kajal',
      'Eyeliner',
      'Mascara',
      'Nail polish',
      'Fairness cream',
      'Highlighter',
      'Bridal makeup kits',
    ],
    description:
      'Married women fast and dress up like brides — biggest single-day spike in mehndi, bridal-style makeup, sindoor and bindi.',
  },
  {
    id: 'dhanteras-2026',
    name: 'Dhanteras',
    date: '2026-11-08',
    type: 'Hindu',
    categories: ['Gift Sets', 'Perfumes & Deodorants', 'Lipstick'],
    products: [
      'Premium cosmetic gift sets',
      'Branded perfume hampers',
      'Skincare gift kits',
    ],
    description:
      'Auspicious for buying — premium cosmetic gift sets and perfume hampers move well.',
  },
  {
    id: 'diwali-2026',
    name: 'Diwali',
    date: '2026-11-10',
    type: 'Hindu',
    categories: [
      'Lipstick',
      'Foundation',
      'Eye Makeup',
      'Mehndi',
      'Bindi & Sindoor',
      'Hair Care',
      'Skin Care',
      'Nail Care',
      'Perfumes & Deodorants',
      'Gift Sets',
    ],
    products: [
      'Lipstick',
      'Liquid lipstick',
      'Foundation',
      'Compact powder',
      'BB cream',
      'CC cream',
      'Highlighter',
      'Blush',
      'Eyeliner',
      'Kajal',
      'Mascara',
      'Eye shadow palettes',
      'Mehndi cones',
      'Bindi',
      'Sindoor',
      'Nail polish',
      'Nail art kits',
      'Perfume',
      'Body mist',
      'Hair serum',
      'Hair spray',
      'Face wash',
      'Face mask sheets',
      'Bridal makeup kits',
      'Cosmetic gift hampers',
    ],
    description:
      'BIGGEST cosmetic retail spike of the year. Plan inventory 4-6 weeks ahead. Every category sees major demand.',
  },
  {
    id: 'bhai-dooj-2026',
    name: 'Bhai Dooj',
    date: '2026-11-12',
    type: 'Hindu',
    categories: ['Gift Sets', 'Perfumes & Deodorants'],
    products: ['Perfume gift sets', 'Grooming kits', 'Cosmetic hampers'],
    description: 'Sister-brother bond — gifting cosmetic and grooming kits.',
  },
  {
    id: 'chhath-puja-2026',
    name: 'Chhath Puja',
    date: '2026-11-15',
    type: 'Hindu',
    categories: ['Bindi & Sindoor', 'Skin Care'],
    products: ['Sindoor', 'Bindi', 'Sandal paste', 'Coconut oil'],
    description: 'Bihar/UP/Jharkhand worship of Sun God — traditional cosmetics.',
  },
  {
    id: 'guru-nanak-jayanti-2026',
    name: 'Guru Nanak Jayanti',
    date: '2026-11-24',
    type: 'Sikh',
    categories: [],
    products: [],
    description: 'Sikh festival — no major cosmetic spike.',
  },
  {
    id: 'christmas-2026',
    name: 'Christmas',
    date: '2026-12-25',
    type: 'Christian',
    categories: [
      'Gift Sets',
      'Perfumes & Deodorants',
      'Lipstick',
      'Skin Care',
    ],
    products: [
      'Perfume gift sets',
      'Skincare gift hampers',
      'Lipstick gift packs',
      'Body mist',
      'Bath & body sets',
      'Cosmetic hampers',
    ],
    description:
      'Major gifting season — premium perfume and skincare hampers move well.',
  },
  {
    id: 'new-year-eve-2026',
    name: "New Year's Eve",
    date: '2026-12-31',
    type: 'Other',
    categories: [
      'Lipstick',
      'Eye Makeup',
      'Foundation',
      'Hair Care',
      'Nail Care',
      'Perfumes & Deodorants',
    ],
    products: [
      'Glitter eye shadow',
      'Bold lipsticks',
      'Highlighter',
      'Setting spray',
      'Hair spray',
      'Glitter nail polish',
      'Perfume',
    ],
    description:
      'Party-makeup spike — bold lips, glitter shadows and long-lasting setting sprays.',
  },

  // ─────────── 2027 (key festivals only — extend as needed) ───────────
  {
    id: 'pongal-2027',
    name: 'Pongal / Makar Sankranti',
    date: '2027-01-14',
    type: 'Hindu',
    categories: ['Skin Care', 'Hair Care', 'Bindi & Sindoor'],
    products: ['Coconut oil', 'Sandalwood face pack', 'Bindi'],
    description: 'Traditional South Indian beauty rituals.',
  },
  {
    id: 'valentines-2027',
    name: "Valentine's Day",
    date: '2027-02-14',
    type: 'Other',
    categories: ['Lipstick', 'Perfumes & Deodorants', 'Gift Sets', 'Nail Care'],
    products: ['Red lipstick', 'Perfume gift sets', 'Nail polish', 'Lip gloss'],
    description: 'Lipstick, perfume and gift hamper demand.',
  },
  {
    id: 'mahashivratri-2027',
    name: 'Maha Shivratri',
    date: '2027-03-06',
    type: 'Hindu',
    categories: ['Bindi & Sindoor', 'Skin Care'],
    products: ['Vibhuti', 'Rose water', 'Sandal paste'],
    description: 'Traditional cosmetic items demand.',
  },
  {
    id: 'holi-2027',
    name: 'Holi',
    date: '2027-03-22',
    type: 'Hindu',
    categories: ['Hair Care', 'Skin Care', 'Body Care'],
    products: ['Coconut oil', 'Cold cream', 'Sunscreen', 'Anti-dandruff shampoo', 'Face wash'],
    description: 'Pre/post-Holi protection and cleansing demand.',
  },
  {
    id: 'eid-ul-fitr-2027',
    name: 'Eid-ul-Fitr',
    date: '2027-03-10',
    type: 'Muslim',
    categories: ['Perfumes & Deodorants', 'Mehndi', 'Lipstick', 'Eye Makeup'],
    products: ['Attar', 'Mehndi', 'Lipstick', 'Kohl', 'Eyeliner'],
    description: 'Eid celebrations drive perfume, mehndi and makeup demand.',
  },
  {
    id: 'raksha-bandhan-2027',
    name: 'Raksha Bandhan',
    date: '2027-08-17',
    type: 'Hindu',
    categories: ['Gift Sets', 'Perfumes & Deodorants', 'Lipstick'],
    products: ['Perfume gift sets', 'Cosmetic hampers'],
    description: 'Cosmetic and grooming gifting.',
  },
  {
    id: 'navratri-2027',
    name: 'Navratri',
    date: '2027-09-30',
    type: 'Hindu',
    categories: ['Lipstick', 'Foundation', 'Eye Makeup', 'Bindi & Sindoor'],
    products: ['Bindi', 'Lipstick', 'Foundation', 'Eyeliner', 'Kajal', 'Nail polish'],
    description: 'Garba dance nights drive heavy makeup demand.',
  },
  {
    id: 'karva-chauth-2027',
    name: 'Karva Chauth',
    date: '2027-10-19',
    type: 'Hindu',
    categories: ['Lipstick', 'Mehndi', 'Bindi & Sindoor', 'Foundation', 'Eye Makeup'],
    products: ['Mehndi', 'Sindoor', 'Bindi', 'Bridal makeup kits', 'Lipstick'],
    description: 'Brides-of-the-day biggest single-day cosmetic spike.',
  },
  {
    id: 'diwali-2027',
    name: 'Diwali',
    date: '2027-10-30',
    type: 'Hindu',
    categories: [
      'Lipstick',
      'Foundation',
      'Eye Makeup',
      'Mehndi',
      'Hair Care',
      'Skin Care',
      'Perfumes & Deodorants',
      'Gift Sets',
    ],
    products: [
      'Lipstick',
      'Foundation',
      'Eye shadow',
      'Mehndi',
      'Perfume',
      'Cosmetic gift hampers',
    ],
    description: 'Biggest cosmetic spike of the year.',
  },
  {
    id: 'christmas-2027',
    name: 'Christmas',
    date: '2027-12-25',
    type: 'Christian',
    categories: ['Gift Sets', 'Perfumes & Deodorants'],
    products: ['Perfume gift sets', 'Skincare hampers', 'Cosmetic hampers'],
    description: 'Christmas gifting season.',
  },
];

export function getUpcomingFestivals(
  fromDate: Date = new Date(),
  daysAhead = 90
): Festival[] {
  const fromMs = fromDate.getTime();
  const toMs = fromMs + daysAhead * 86400000;
  return FESTIVALS.filter((f) => {
    const t = new Date(f.date).getTime();
    return t >= fromMs && t <= toMs;
  })
    .filter((f) => f.products.length > 0) // hide festivals with no cosmetic relevance
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

export function getFestivalsByYear(year: number): Festival[] {
  return FESTIVALS.filter((f) => f.date.startsWith(String(year)));
}

export function daysUntil(festivalDate: string, from: Date = new Date()): number {
  const t = new Date(festivalDate).getTime();
  return Math.max(0, Math.ceil((t - from.getTime()) / 86400000));
}
