import { API_URL } from './config';
import * as SecureStore from 'expo-secure-store';

const getBaseUrl = (): string => {
  const cleaned = API_URL.replace(/\/api\/?$/i, '').replace(/\/$/, '');
  return `${cleaned}/api`;
};

async function getStoredToken(): Promise<string | null> {
  const candidateKeys = ['rovaya.accessToken', 'accessToken', 'token', 'userToken', 'rovaya.token'];
  for (const key of candidateKeys) {
    try {
      const value = await SecureStore.getItemAsync(key);
      if (value && typeof value === 'string' && value.length > 10) return value;
    } catch { /* تجاهل */ }
  }
  return null;
}

async function safeJson(response: Response): Promise<any> {
  const text = await response.text();
  if (!text || text.trim().length === 0) return null;
  try { return JSON.parse(text); } catch { return null; }
}

// ✅ أنواع الأماكن التجارية
export interface BusinessPlace {
  id: number;
    averageRating?: number;
  reviewsCount?: number;
  ownerId: string;
  ownerName?: string | null;
  name: string;
  category: number | string;
  categoryLabel: string;
  latitude: number;
  longitude: number;
  address?: string | null;
  description?: string | null;
  phone?: string | null;
  workingHours?: string | null;
  images: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt?: string | null;
}

// ✅ خريطة تحويل أرقام الـ Enum إلى مفاتيح نصية
export const CATEGORY_KEYS: Record<number, string> = {
  1: 'Restaurant', 2: 'Cafe', 3: 'Hotel', 4: 'Hospital', 5: 'Clinic',
  6: 'School', 7: 'University', 8: 'Pharmacy', 9: 'GasStation',
  10: 'Supermarket', 11: 'Bank', 12: 'Atm', 13: 'TouristAttraction',
  14: 'Museum', 15: 'Mosque', 16: 'Church', 17: 'Parking',
  18: 'CarRepair', 19: 'Bakery', 20: 'ClothingStore', 21: 'Gym',
  22: 'Park', 23: 'Landmark', 24: 'Other',
};

export const CATEGORY_META: Record<string, { ar: string; en: string; icon: string; color: string }> = {
  Restaurant:       { ar: 'مطعم',        en: 'Restaurant',        icon: 'restaurant',        color: '#EF4444' },
  Cafe:             { ar: 'مقهى',        en: 'Cafe',              icon: 'cafe',              color: '#B45309' },
  Hotel:            { ar: 'فندق',        en: 'Hotel',             icon: 'bed',               color: '#0EA5E9' },
  Hospital:         { ar: 'مستشفى',      en: 'Hospital',          icon: 'medkit',            color: '#DC2626' },
  Clinic:           { ar: 'عيادة',       en: 'Clinic',            icon: 'first-aid',         color: '#F87171' },
  School:           { ar: 'مدرسة',       en: 'School',            icon: 'school',            color: '#6366F1' },
  University:       { ar: 'جامعة',       en: 'University',        icon: 'school',            color: '#4F46E5' },
  Pharmacy:         { ar: 'صيدلية',      en: 'Pharmacy',          icon: 'medkit',            color: '#10B981' },
  GasStation:       { ar: 'محطة وقود',   en: 'Gas Station',       icon: 'car-sport',         color: '#F59E0B' },
  Supermarket:      { ar: 'سوبرماركت',   en: 'Supermarket',       icon: 'cart',              color: '#0D9488' },
  Bank:             { ar: 'بنك',         en: 'Bank',              icon: 'business',          color: '#1D4ED8' },
  Atm:              { ar: 'صراف آلي',    en: 'ATM',               icon: 'card',              color: '#64748B' },
  TouristAttraction:{ ar: 'معلم سياحي',  en: 'Attraction',        icon: 'camera',            color: '#8B5CF6' },
  Museum:           { ar: 'متحف',        en: 'Museum',            icon: 'library',           color: '#78716C' },
  Mosque:           { ar: 'مسجد',        en: 'Mosque',            icon: 'moon',              color: '#059669' },
  Church:           { ar: 'كنيسة',       en: 'Church',            icon: 'church',            color: '#2563EB' },
  Parking:          { ar: 'موقف سيارات', en: 'Parking',           icon: 'car',               color: '#475569' },
  CarRepair:        { ar: 'ورشة سيارات', en: 'Car Repair',        icon: 'construct',         color: '#EA580C' },
  Bakery:           { ar: 'مخبز',        en: 'Bakery',            icon: 'nutrition',         color: '#D97706' },
  ClothingStore:    { ar: 'متجر ملابس',  en: 'Clothing',          icon: 'shirt',             color: '#EC4899' },
  Gym:              { ar: 'نادي رياضي',  en: 'Gym',               icon: 'barbell',           color: '#BE123C' },
  Park:             { ar: 'حديقة',       en: 'Park',              icon: 'leaf',              color: '#16A34A' },
  Landmark:         { ar: 'معلم بارز',   en: 'Landmark',          icon: 'flag',              color: '#9333EA' },
  Other:            { ar: 'أخرى',        en: 'Other',             icon: 'location',          color: '#6B7280' },
};

export const resolveCategoryKey = (raw: number | string): string => {
  if (typeof raw === 'number') return CATEGORY_KEYS[raw] ?? 'Other';
  if (typeof raw === 'string' && CATEGORY_META[raw]) return raw;
  return 'Other';
};

export const resolveCategoryMeta = (raw: number | string) =>
  CATEGORY_META[resolveCategoryKey(raw)] ?? CATEGORY_META.Other;

// ✅ جلب كل الأماكن النشطة (للخريطة - بدون توكن)
export async function getActiveBusinessPlaces(): Promise<BusinessPlace[]> {
  try {
    const response = await fetch(`${getBaseUrl()}/auth/account/business-places/public`, {
      headers: { 'Accept': 'application/json' },
    });
    const data = await safeJson(response);
    return data?.success ? (data.data || []) : [];
  } catch {
    return [];
  }
}

export async function getMyBusinessPlaces(): Promise<BusinessPlace[]> {
  try {
    const token = await getStoredToken();
    if (!token) return [];
    const response = await fetch(`${getBaseUrl()}/auth/account/business-places/my`, {
      headers: { 'Authorization': `Bearer ${token}`, 'Accept': 'application/json' },
    });
    const data = await safeJson(response);
    return data?.success ? (data.data || []) : [];
  } catch {
    return [];
  }
}

export async function createBusinessPlace(payload: {
  name: string;
  category: number;
  latitude: number;
  longitude: number;
  address?: string;
  description?: string;
  phone?: string;
  workingHours?: string;
  images?: { uri: string; name: string; type: string }[];
}): Promise<{ success: boolean; message: string; data?: BusinessPlace }> {
  try {
    const token = await getStoredToken();
    if (!token) return { success: false, message: 'يرجى تسجيل الدخول أولاً' };

    const fd = new FormData();
    fd.append('Name', payload.name);
    fd.append('Category', String(payload.category));
    fd.append('Latitude', String(payload.latitude));
    fd.append('Longitude', String(payload.longitude));
    if (payload.address) fd.append('Address', payload.address);
    if (payload.description) fd.append('Description', payload.description);
    if (payload.phone) fd.append('Phone', payload.phone);
    if (payload.workingHours) fd.append('WorkingHours', payload.workingHours);

    payload.images?.forEach((img, idx) => {
      fd.append('Images', {
        uri: img.uri,
        name: img.name || `image_${idx}.jpg`,
        type: img.type || 'image/jpeg',
      } as any);
    });

    const response = await fetch(`${getBaseUrl()}/auth/account/business-places`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/json',
      },
      body: fd as any,
    });

    const data = await safeJson(response);
    return {
      success: data?.success === true,
      message: data?.message || (response.ok ? 'تمت الإضافة بنجاح' : 'فشل الإضافة'),
      data: data?.data,
    };
  } catch (error: any) {
    return { success: false, message: error?.message || 'خطأ في الشبكة' };
  }
}

export async function deleteBusinessPlace(id: number): Promise<{ success: boolean; message: string }> {
  try {
    const token = await getStoredToken();
    if (!token) return { success: false, message: 'يرجى تسجيل الدخول أولاً' };

    const response = await fetch(`${getBaseUrl()}/auth/account/business-places/${id}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}`, 'Accept': 'application/json' },
    });
    const data = await safeJson(response);
    return {
      success: data?.success === true,
      message: data?.message || (response.ok ? 'تم الحذف' : 'فشل الحذف'),
    };
  } catch (error: any) {
    return { success: false, message: error?.message || 'خطأ في الشبكة' };
  }
}

// ✅ الاحتفاظ بالدوال السابقة
export async function getVerificationStatus(): Promise<any> {
  try {
    const token = await getStoredToken();
    if (!token) return null;
    const response = await fetch(`${getBaseUrl()}/auth/account/business-verification/my-status`, {
      headers: { 'Authorization': `Bearer ${token}`, 'Accept': 'application/json' },
    });
    const data = await safeJson(response);
    return data?.success ? data.data : null;
  } catch { return null; }
}

export async function submitVerificationRequest(payload: any): Promise<{ success: boolean; message: string; data?: any }> {
  try {
    const token = await getStoredToken();
    if (!token) return { success: false, message: 'يرجى تسجيل الدخول أولاً' };
    const response = await fetch(`${getBaseUrl()}/auth/account/business-verification/submit`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await safeJson(response);
    return {
      success: data?.success === true,
      message: data?.message || (response.ok ? 'تم الإرسال' : 'فشل الإرسال'),
      data: data?.data,
    };
  } catch (error: any) {
    return { success: false, message: error?.message || 'خطأ في الشبكة' };
  }
}



export async function updateBusinessPlace(
  id: number,
  payload: {
    name: string;
    category: number;
    latitude: number;
    longitude: number;
    address?: string;
    description?: string;
    phone?: string;
    workingHours?: string;
    isActive?: boolean; // ✅ جديد
    existingImages?: string[];
    newImages?: { uri: string; name: string; type: string }[];
  }
): Promise<{ success: boolean; message: string; data?: any }> {
  try {
    const token = await getStoredToken();
    if (!token) return { success: false, message: 'يرجى تسجيل الدخول أولاً' };

    const fd = new FormData();
    fd.append('Id', String(id));
    fd.append('Name', payload.name);
    fd.append('Category', String(payload.category));
    fd.append('Latitude', String(payload.latitude));
    fd.append('Longitude', String(payload.longitude));
    // ✅ ✅ ✅ أرسل IsActive دائماً (افتراضي true) حتى لا يختفي المكان
    fd.append('IsActive', String(payload.isActive !== false));

    if (payload.address) fd.append('Address', payload.address);
    if (payload.description) fd.append('Description', payload.description);
    if (payload.phone) fd.append('Phone', payload.phone);
    if (payload.workingHours) fd.append('WorkingHours', payload.workingHours);

    if (payload.existingImages && payload.existingImages.length > 0) {
      payload.existingImages.forEach((url) => {
        fd.append('ExistingImages', url);
      });
    }

    if (payload.newImages && payload.newImages.length > 0) {
      payload.newImages.forEach((img, i) => {
        fd.append('NewImages', {
          uri: img.uri,
          name: img.name || `new_image_${i}.jpg`,
          type: img.type || 'image/jpeg',
        } as any);
      });
    }

    // ✅ ✅ ✅ الإصلاح الأهم: استخدام getBaseUrl() بدلاً من API_URL/api
    // المشكلة القديمة: API_URL = "https://.../api" → URL = "https://.../api/api/..." ❌
    const url = `${getBaseUrl()}/auth/account/business-places`;
    console.log('[updateBusinessPlace] URL:', url, '| id:', id);

    const response = await fetch(url, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/json',
        // ❌ لا تضع Content-Type يدوياً مع FormData — يفسد الـ boundary
      },
      body: fd as any,
    });

    const data = await safeJson(response);

    // ✅ ✅ ✅ رسالة خطأ مفصّلة حسب حالة HTTP
    if (!response.ok) {
      let msg = data?.message || '';
      if (!msg) {
        switch (response.status) {
          case 400: msg = 'بيانات غير صالحة (400)'; break;
          case 401: msg = 'انتهت الجلسة، سجّل دخولك مجدداً (401)'; break;
          case 403: msg = 'لا تملك صلاحية التعديل (403)'; break;
          case 404: msg = 'المكان غير موجود (404)'; break;
          case 500: msg = 'خطأ في الخادم (500)'; break;
          default: msg = `خطأ HTTP ${response.status}`;
        }
      }
      // ✅ ادمج أخطاء ModelState إن وجدت (ASP.NET validation)
      if (data?.errors && typeof data.errors === 'object') {
        const flat = Object.entries(data.errors)
          .map(([k, v]: [string, any]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
          .join(' | ');
        msg = `${msg} — ${flat}`;
      }
      console.warn('[updateBusinessPlace] Failed:', response.status, msg, data);
      return { success: false, message: msg };
    }

    return {
      success: data?.success === true,
      message: data?.message || 'تم تحديث المكان بنجاح',
      data: data?.data,
    };
  } catch (error: any) {
    console.error('[updateBusinessPlace] Exception:', error);
    return { success: false, message: error?.message || 'خطأ في الشبكة' };
  }
}



export interface BusinessReview {
  id: number;
  userId: string;
  userName: string;
  rating: number;
  comment?: string | null;
  createdAt: string;
  updatedAt?: string | null;
  isMine: boolean;
}

export interface PlaceReviews {
  averageRating: number;
  reviewsCount: number;
  myReview?: BusinessReview | null;
  reviews: BusinessReview[];
}

// التوكن اختياري هنا: لو موجود بيرجع isMine / myReview
export async function getPlaceReviews(placeId: number): Promise<PlaceReviews | null> {
  try {
    const token = await getStoredToken();
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`${getBaseUrl()}/auth/account/business-places/${placeId}/reviews`, { headers });
    const data = await safeJson(response);
    return data?.success ? data.data : null;
  } catch {
    return null;
  }
}

export async function submitReview(
  placeId: number, rating: number, comment?: string
): Promise<{ success: boolean; message: string }> {
  try {
    const token = await getStoredToken();
    if (!token) return { success: false, message: 'سجّل دخولك أولاً لتتمكن من التقييم' };
    const response = await fetch(`${getBaseUrl()}/auth/account/business-places/${placeId}/reviews`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ rating, comment }),
    });
    const data = await safeJson(response);
    return {
      success: data?.success === true,
      message: data?.message || (response.ok ? 'تم حفظ تقييمك' : 'فشل حفظ التقييم'),
    };
  } catch (e: any) {
    return { success: false, message: e?.message || 'خطأ في الشبكة' };
  }
}

export async function deleteMyReview(placeId: number): Promise<{ success: boolean; message: string }> {
  try {
    const token = await getStoredToken();
    if (!token) return { success: false, message: 'سجّل دخولك أولاً' };
    const response = await fetch(`${getBaseUrl()}/auth/account/business-places/${placeId}/reviews/my`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    const data = await safeJson(response);
    return { success: data?.success === true, message: data?.message || '' };
  } catch (e: any) {
    return { success: false, message: e?.message || 'خطأ في الشبكة' };
  }
}