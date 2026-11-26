import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Image, Keyboard, KeyboardAvoidingView, Modal, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import MapView, { PROVIDER_GOOGLE, Region } from 'react-native-maps';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Brand } from '@/constants/brand';
import { Stars } from '@/components/stars';
import {
  CATEGORY_META, BusinessPlace, createBusinessPlace, updateBusinessPlace,
  getMyBusinessPlaces, deleteBusinessPlace, getVerificationStatus,
  PlaceReviews, getPlaceReviews,
} from '@/api/business';

// ───────────────────────── ثوابت ─────────────────────────

const CATEGORY_LIST = [
  { value: 1, key: 'Restaurant' }, { value: 2, key: 'Cafe' },
  { value: 3, key: 'Hotel' }, { value: 4, key: 'Hospital' },
  { value: 5, key: 'Clinic' }, { value: 6, key: 'School' },
  { value: 7, key: 'University' }, { value: 8, key: 'Pharmacy' },
  { value: 9, key: 'GasStation' }, { value: 10, key: 'Supermarket' },
  { value: 11, key: 'Bank' }, { value: 12, key: 'Atm' },
  { value: 13, key: 'TouristAttraction' }, { value: 14, key: 'Museum' },
  { value: 15, key: 'Mosque' }, { value: 16, key: 'Church' },
  { value: 17, key: 'Parking' }, { value: 18, key: 'CarRepair' },
  { value: 19, key: 'Bakery' }, { value: 20, key: 'ClothingStore' },
  { value: 21, key: 'Gym' }, { value: 22, key: 'Park' },
  { value: 23, key: 'Landmark' }, { value: 24, key: 'Other' },
];

const DEFAULT_REGION: Region = {
  latitude: 31.9038, longitude: 35.2034,
  latitudeDelta: 0.05, longitudeDelta: 0.05,
};

const MAX_IMAGES = 5;
const DESC_MAX = 300;

type MapStyleKey = 'standard' | 'terrain' | 'satellite' | 'hybrid';
const MAP_STYLES: {
  key: MapStyleKey; ar: string; en: string; icon: string;
  bg: string; fg: string; accent: string;
}[] = [
  { key: 'standard', ar: 'عادية', en: 'Default', icon: 'map', bg: '#E8F0E8', fg: '#2E7D4F', accent: '#4CAF50' },
  { key: 'terrain', ar: 'تضاريس', en: 'Terrain', icon: 'trail-sign', bg: '#F5E6C8', fg: '#8A6A2F', accent: '#D4A24C' },
  { key: 'satellite', ar: 'أقمار صناعية', en: 'Satellite', icon: 'earth', bg: '#1E3A2F', fg: '#BFE3C8', accent: '#2F5D4A' },
  { key: 'hybrid', ar: 'هجينة', en: 'Hybrid', icon: 'layers', bg: '#2A4A5E', fg: '#C9E4F2', accent: '#3D6B85' },
];

const DAYS = [
  { ar: 'السبت', en: 'Saturday', sar: 'سب', sen: 'Sat' },
  { ar: 'الأحد', en: 'Sunday', sar: 'أح', sen: 'Sun' },
  { ar: 'الاثنين', en: 'Monday', sar: 'اث', sen: 'Mon' },
  { ar: 'الثلاثاء', en: 'Tuesday', sar: 'ثل', sen: 'Tue' },
  { ar: 'الأربعاء', en: 'Wednesday', sar: 'أر', sen: 'Wed' },
  { ar: 'الخميس', en: 'Thursday', sar: 'خم', sen: 'Thu' },
  { ar: 'الجمعة', en: 'Friday', sar: 'جم', sen: 'Fri' },
];

const DAY_PRESETS = [
  { ar: 'كل الأيام', en: 'Every day', days: [0, 1, 2, 3, 4, 5, 6] },
  { ar: 'السبت - الخميس', en: 'Sat - Thu', days: [0, 1, 2, 3, 4, 5] },
  { ar: 'الأحد - الخميس', en: 'Sun - Thu', days: [1, 2, 3, 4, 5] },
];

const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => i * 30);
const TIME_ROW_H = 52;

type HoursMode = 'none' | 'custom' | '24h';
type SearchResult = {
  id: string; title: string; subtitle: string; lat: number; lng: number;
  bbox?: [number, number, number, number];
};

// ───────────────────────── دوال مساعدة ─────────────────────────

const metaOf = (category: unknown) => {
  const n = typeof category === 'number' ? category : Number(category);
  const key = CATEGORY_LIST.find((c) => c.value === n)?.key || 'Other';
  return CATEGORY_META[key] || CATEGORY_META.Other;
};

const fmtTime = (mins: number, ar: boolean) => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h >= 12 ? (ar ? 'م' : 'PM') : (ar ? 'ص' : 'AM');
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
};

const summarizeDays = (sel: number[], ar: boolean) => {
  const sorted = [...sel].sort((a, b) => a - b);
  const name = (i: number) => (ar ? DAYS[i].ar : DAYS[i].en);
  if (sorted.length === 0) return '';
  if (sorted.length === 7) return ar ? 'يومياً' : 'Daily';
  const contiguous = sorted.every((v, i) => i === 0 || v === sorted[i - 1] + 1);
  if (contiguous && sorted.length > 2) return `${name(sorted[0])} - ${name(sorted[sorted.length - 1])}`;
  return sorted.map(name).join(ar ? '، ' : ', ');
};

const sameDays = (a: number[], b: number[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

// تحليل نص ساعات العمل لاستعادة حالة الـ UI عند التعديل
const parseWorkingHours = (text?: string | null): { mode: HoursMode; days: number[]; open: number; close: number } => {
  const fallback = { mode: 'none' as HoursMode, days: [0, 1, 2, 3, 4, 5], open: 8 * 60, close: 22 * 60 };
  if (!text) return fallback;

  if (text.includes('24')) return { ...fallback, mode: '24h' };

  const timeRegex = /(\d{1,2}):(\d{2})\s*(ص|م|AM|PM)/gi;
  const matches = [...text.matchAll(timeRegex)];
  if (matches.length < 2) return { ...fallback, mode: 'custom' };

  const parseOne = (m: RegExpMatchArray) => {
    const h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    const suffix = m[3].toUpperCase();
    const isPM = suffix === 'م' || suffix === 'PM';
    const h24 = isPM ? (h === 12 ? 12 : h + 12) : (h === 12 ? 0 : h);
    return h24 * 60 + min;
  };

  const open = parseOne(matches[0]);
  const close = parseOne(matches[1]);

  const foundDays: number[] = [];
  DAYS.forEach((d, i) => {
    if (text.includes(d.sar) || text.includes(d.en) || text.includes(d.sen)) {
      foundDays.push(i);
    }
  });

  const days = foundDays.length > 0 ? foundDays : fallback.days;
  return { mode: 'custom', days, open, close };
};

// ───────────────────────── الشاشة ─────────────────────────

export default function AddBusinessPlaceScreen() {
  const { i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const isArabic = !!i18n.language?.startsWith('ar');
  const tr = (ar: string, en: string) => (isArabic ? ar : en);
  const align = { textAlign: isArabic ? ('right' as const) : ('left' as const) };

  const [canAdd, setCanAdd] = useState<boolean | null>(null);
  const [places, setPlaces] = useState<BusinessPlace[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [editingPlace, setEditingPlace] = useState<BusinessPlace | null>(null);
  const isEditMode = !!editingPlace;

  const [name, setName] = useState('');
  const [categoryValue, setCategoryValue] = useState<number | null>(null);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [phone, setPhone] = useState('');
  const [images, setImages] = useState<any[]>([]);
  const [focused, setFocused] = useState<string | null>(null);

  const [hoursMode, setHoursMode] = useState<HoursMode>('none');
  const [openDays, setOpenDays] = useState<number[]>([0, 1, 2, 3, 4, 5]);
  const [openMin, setOpenMin] = useState(8 * 60);
  const [closeMin, setCloseMin] = useState(22 * 60);
  const [timePicker, setTimePicker] = useState<null | 'open' | 'close'>(null);
  const timeScrollRef = useRef<ScrollView>(null);

  const [mapOpen, setMapOpen] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [mapRegion, setMapRegion] = useState<Region>(DEFAULT_REGION);
  const [locLoading, setLocLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [mapStyle, setMapStyle] = useState<MapStyleKey>('standard');
  const [layersOpen, setLayersOpen] = useState(false);
  const mapRef = useRef<MapView>(null);
  const regionRef = useRef<Region>(DEFAULT_REGION);

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [showResults, setShowResults] = useState(false);
  const [searchDone, setSearchDone] = useState(false);

  // ✅ التقييمات
  const [reviewsPlace, setReviewsPlace] = useState<BusinessPlace | null>(null);
  const [reviewsData, setReviewsData] = useState<PlaceReviews | null>(null);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const reviewsReq = useRef(0);

  const openReviews = async (p: BusinessPlace) => {
    const id = ++reviewsReq.current;
    setReviewsPlace(p);
    setReviewsData(null);
    setReviewsLoading(true);
    const d = await getPlaceReviews(p.id);
    if (id !== reviewsReq.current) return; // تجاهل الرد القديم لو انفتح مكان ثاني
    setReviewsData(d);
    setReviewsLoading(false);
  };

  const closeReviews = () => {
    reviewsReq.current++;
    setReviewsPlace(null);
  };

  const loadAll = useCallback(async () => {
    setLoadingList(true);
    const [status, list] = await Promise.all([
      getVerificationStatus(),
      getMyBusinessPlaces(),
    ]);
    const normalized = typeof status?.status === 'number'
      ? ['NotVerified', 'Pending', 'Verified', 'Rejected'][status.status]
      : status?.status;
    setCanAdd(normalized === 'Verified');
    setPlaces(list);
    setLoadingList(false);
  }, []);

  useFocusEffect(useCallback(() => { loadAll(); }, [loadAll]));

  const resetForm = () => {
    setEditingPlace(null);
    setName(''); setCategoryValue(null); setAddress('');
    setDescription(''); setPhone('');
    setImages([]); setCoords(null);
    setHoursMode('none'); setOpenDays([0, 1, 2, 3, 4, 5]);
    setOpenMin(8 * 60); setCloseMin(22 * 60);
  };

  const openForm = () => { resetForm(); setFormOpen(true); };

  const openEditForm = (place: BusinessPlace) => {
    setEditingPlace(place);
    setName(place.name);
    setCategoryValue(place.category as number);
    setAddress(place.address || '');
    setDescription(place.description || '');
    setPhone(place.phone || '');
    setCoords({ lat: place.latitude, lng: place.longitude });

    if (place.images && place.images.length > 0) {
      setImages(place.images.map((url) => ({ uri: url, isExisting: true })));
    } else {
      setImages([]);
    }

    const parsed = parseWorkingHours(place.workingHours);
    setHoursMode(parsed.mode);
    setOpenDays(parsed.days);
    setOpenMin(parsed.open);
    setCloseMin(parsed.close);

    setFormOpen(true);
  };

  const toggleDay = (i: number) =>
    setOpenDays((p) => (p.includes(i) ? p.filter((d) => d !== i) : [...p, i]));

  const buildHours = (): string | undefined => {
    if (hoursMode === 'none') return undefined;
    if (hoursMode === '24h') return tr('مفتوح 24 ساعة', 'Open 24 hours');
    const days = summarizeDays(openDays, isArabic);
    return `${days}: ${fmtTime(openMin, isArabic)} - ${fmtTime(closeMin, isArabic)}`;
  };

  const hoursPreview = buildHours();

  const applyRegion = (r: Region, ms = 450) => {
    regionRef.current = r;
    setMapRegion(r);
    mapRef.current?.animateToRegion(r, ms);
  };

  const goToMyLocation = async () => {
    setLocLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        applyRegion({
          latitude: pos.coords.latitude, longitude: pos.coords.longitude,
          latitudeDelta: 0.005, longitudeDelta: 0.005,
        });
      } else {
        Alert.alert(
          tr('إذن مطلوب', 'Permission'),
          tr('فعّل إذن الموقع لاستخدام موقعك الحالي', 'Enable location permission to use your position'),
        );
      }
    } catch { /* تجاهل */ }
    finally { setLocLoading(false); }
  };

  const openMapPicker = async () => {
    setQuery(''); setResults([]); setShowResults(false); setSearchDone(false); setLayersOpen(false);

    if (coords) {
      const r = { latitude: coords.lat, longitude: coords.lng, latitudeDelta: 0.005, longitudeDelta: 0.005 };
      regionRef.current = r;
      setMapRegion(r);
      setMapOpen(true);
      return;
    }

    setMapOpen(true);
    setLocLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        applyRegion({
          latitude: pos.coords.latitude, longitude: pos.coords.longitude,
          latitudeDelta: 0.01, longitudeDelta: 0.01,
        }, 400);
      }
    } catch { /* تجاهل */ }
    finally { setLocLoading(false); }
  };

  const confirmLocation = () => {
    setCoords({ lat: mapRegion.latitude, lng: mapRegion.longitude });
    setMapOpen(false);
  };

  const zoom = (factor: number) => {
    const r = regionRef.current;
    const next: Region = {
      ...r,
      latitudeDelta: Math.min(Math.max(r.latitudeDelta * factor, 0.0003), 60),
      longitudeDelta: Math.min(Math.max(r.longitudeDelta * factor, 0.0003), 60),
    };
    applyRegion(next, 250);
  };

  // البحث المتدرج الذكي (فلسطين أولاً، ثم عالمي)
  const runSearch = async () => {
    const q = query.trim();
    if (q.length < 2) return;
    Keyboard.dismiss();
    setSearching(true);
    setSearchDone(false);
    setLayersOpen(false);

    let found: SearchResult[] = [];

    const fetchNominatim = async (countryCode?: string) => {
      let url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=${isArabic ? 'ar' : 'en'}&q=${encodeURIComponent(q)}`;
      if (countryCode) {
        url += `&countrycodes=${countryCode}`;
      }
      const res = await fetch(url, {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'RovayaApp/1.0'
        }
      });
      return await res.json();
    };

    try {
      let json = await fetchNominatim('ps');
      if (!Array.isArray(json) || json.length === 0) {
        json = await fetchNominatim(undefined);
      }

      found = (Array.isArray(json) ? json : []).map((it: any) => {
        const parts = String(it.display_name || '').split(',').map((s: string) => s.trim());
        const bb = it.boundingbox?.map(Number);
        return {
          id: String(it.place_id),
          title: it.name || parts[0] || q,
          subtitle: parts.slice(1, 4).join('، '),
          lat: Number(it.lat),
          lng: Number(it.lon),
          bbox: bb && bb.length === 4 ? ([bb[0], bb[1], bb[2], bb[3]] as [number, number, number, number]) : undefined,
        };
      });
    } catch (e) {
      console.error("Nominatim search failed", e);
      try {
        const geo = await Location.geocodeAsync(q);
        found = geo.slice(0, 5).map((g, i) => ({
          id: `geo-${i}`, title: q, subtitle: `${g.latitude.toFixed(4)}, ${g.longitude.toFixed(4)}`,
          lat: g.latitude, lng: g.longitude,
        }));
      } catch { /* لا نتائج */ }
    }

    setResults(found);
    setShowResults(true);
    setSearchDone(true);
    setSearching(false);
  };

  const pickResult = (r: SearchResult) => {
    let region: Region;
    if (r.bbox) {
      const [s, n, w, e] = r.bbox;
      region = {
        latitude: r.lat, longitude: r.lng,
        latitudeDelta: Math.max((n - s) * 1.3, 0.004),
        longitudeDelta: Math.max((e - w) * 1.3, 0.004),
      };
    } else {
      region = { latitude: r.lat, longitude: r.lng, latitudeDelta: 0.01, longitudeDelta: 0.01 };
    }
    applyRegion(region, 600);
    setQuery(r.title);
    setShowResults(false);
    setSearchDone(false);
    if (!address.trim()) setAddress(r.subtitle ? `${r.title}، ${r.subtitle.split('،')[0]}` : r.title);
  };

  const pickImages = async () => {
    if (images.length >= MAX_IMAGES) {
      Alert.alert(tr('تنبيه', 'Alert'), tr('الحد الأقصى 5 صور', 'Max 5 images'));
      return;
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(tr('إذن مطلوب', 'Permission'), tr('السماح بالوصول إلى الصور', 'Allow photos access'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], allowsMultipleSelection: true,
      quality: 0.7, selectionLimit: MAX_IMAGES - images.length,
    });
    if (!result.canceled && result.assets) {
      setImages((p) => [...p, ...result.assets.map((a) => ({ ...a, isExisting: false }))]);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) return Alert.alert(tr('تنبيه', 'Alert'), tr('أدخل اسم المكان', 'Enter name'));
    if (!categoryValue) return Alert.alert(tr('تنبيه', 'Alert'), tr('اختر الفئة', 'Select category'));
    if (!coords) return Alert.alert(tr('تنبيه', 'Alert'), tr('حدد الموقع على الخريطة', 'Pick location'));
    if (hoursMode === 'custom' && openDays.length === 0) {
      return Alert.alert(tr('تنبيه', 'Alert'), tr('اختر يوم عمل واحداً على الأقل', 'Select at least one working day'));
    }

    setSaving(true);
    try {
      const existingImages = images
        .filter((img) => img.isExisting || (typeof img.uri === 'string' && /^https?:\/\//i.test(img.uri)))
        .map((img) => img.uri);

      const newImages = images
        .filter((img) => !img.isExisting && !(typeof img.uri === 'string' && /^https?:\/\//i.test(img.uri)))
        .map((img, i) => ({
          uri: img.uri,
          name: img.fileName || `image_${i}.jpg`,
          type: img.mimeType || 'image/jpeg',
        }));

      if (isEditMode && editingPlace) {
        const res = await updateBusinessPlace(editingPlace.id, {
          name: name.trim(),
          category: categoryValue,
          latitude: coords.lat,
          longitude: coords.lng,
          address: address.trim() || undefined,
          description: description.trim() || undefined,
          phone: phone.trim() || undefined,
          workingHours: buildHours(),
          existingImages,
          newImages,
        });

        if (res.success) {
          Alert.alert(tr('تم بنجاح', 'Success'), res.message, [
            { text: 'OK', onPress: () => { setFormOpen(false); resetForm(); loadAll(); } },
          ]);
        } else {
          Alert.alert(tr('فشل', 'Failed'), res.message);
        }
      } else {
        const res = await createBusinessPlace({
          name: name.trim(),
          category: categoryValue,
          latitude: coords.lat,
          longitude: coords.lng,
          address: address.trim() || undefined,
          description: description.trim() || undefined,
          phone: phone.trim() || undefined,
          workingHours: buildHours(),
          images: images.map((img, i) => ({
            uri: img.uri,
            name: img.fileName || `image_${i}.jpg`,
            type: img.mimeType || 'image/jpeg',
          })),
        });

        if (res.success) {
          Alert.alert(tr('تم بنجاح', 'Success'), res.message, [
            { text: 'OK', onPress: () => { setFormOpen(false); resetForm(); loadAll(); } },
          ]);
        } else {
          Alert.alert(tr('فشل', 'Failed'), res.message);
        }
      }
    } catch (e: any) {
      Alert.alert(tr('خطأ', 'Error'), e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (place: BusinessPlace) => {
    Alert.alert(
      tr('حذف المكان', 'Delete Place'),
      tr(`هل تريد حذف "${place.name}" نهائياً؟`, `Delete "${place.name}" permanently?`),
      [
        { text: tr('إلغاء', 'Cancel'), style: 'cancel' },
        {
          text: tr('حذف', 'Delete'), style: 'destructive',
          onPress: async () => {
            const res = await deleteBusinessPlace(place.id);
            if (res.success) {
              Alert.alert(tr('تم', 'Done'), tr('تم حذف المكان', 'Place deleted'));
              loadAll();
            } else {
              Alert.alert(tr('فشل', 'Failed'), res.message);
            }
          },
        },
      ]
    );
  };

  const selectedCategory = categoryValue
    ? CATEGORY_META[CATEGORY_LIST.find((c) => c.value === categoryValue)?.key || 'Other']
    : null;

  const inputStyle = (key: string, extra?: any) => [
    styles.input, align, focused === key && styles.inputFocused, extra,
  ];

  const Header = ({ title, onBack }: { title: string; onBack: () => void }) => (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <Pressable onPress={onBack} style={styles.backButton} hitSlop={8}>
        <Ionicons name={isArabic ? 'arrow-forward' : 'arrow-back'} size={22} color={Brand.greenText} />
      </Pressable>
      <Text style={styles.headerTitle}>{title}</Text>
      <View style={{ width: 42 }} />
    </View>
  );

  const activeTimeValue = timePicker === 'open' ? openMin : closeMin;

  // ───── شاشة منع الوصول ─────
  if (canAdd === false) {
    return (
      <View style={styles.container}>
        <Header title={tr('إضافة مكان', 'Add Place')} onBack={() => router.back()} />
        <View style={styles.blockedWrap}>
          <View style={styles.blockedIconRing}>
            <View style={styles.blockedIconInner}>
              <Ionicons name="shield-checkmark" size={40} color="#B45309" />
            </View>
          </View>
          <Text style={styles.blockedTitle}>{tr('وثّق حسابك أولاً', 'Verify your account first')}</Text>
          <Text style={styles.blockedText}>
            {tr('لإضافة نشاطك التجاري على الخريطة، نحتاج أولاً إلى توثيق حسابك كصاحب عمل.',
                'To put your business on the map, we first need to verify your account as a business owner.')}
          </Text>
          <Pressable style={styles.blockedBtn} onPress={() => router.push('/profile/verification-request')}>
            <Text style={styles.blockedBtnText}>{tr('ابدأ طلب التوثيق', 'Start verification')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  // ───── الشاشة الرئيسية ─────
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.container}>
      <Header title={tr('أماكني التجارية', 'My Business Places')} onBack={() => router.back()} />

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 100 }}
        showsVerticalScrollIndicator={false}
      >
        {!loadingList && places.length > 0 && (
          <View style={styles.summary}>
            <View style={styles.summaryIcon}>
              <Ionicons name="storefront" size={22} color={Brand.green} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.summaryNumber, align]}>{places.length}</Text>
              <Text style={[styles.summaryLabel, align]}>
                {tr(places.length === 1 ? 'مكان على الخريطة' : 'أماكن على الخريطة', places.length === 1 ? 'place on the map' : 'places on the map')}
              </Text>
            </View>
          </View>
        )}

        {loadingList ? (
          <View style={styles.loadingWrap}><ActivityIndicator color={Brand.green} size="large" /></View>
        ) : places.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <Ionicons name="storefront-outline" size={44} color={Brand.green} />
            </View>
            <Text style={styles.emptyTitle}>{tr('لا توجد أماكن بعد', 'No places yet')}</Text>
            <Text style={styles.emptyText}>
              {tr('أضف نشاطك التجاري ليجده الناس على خريطة روفايا.', 'Add your business so people can find it on the Rofaya map.')}
            </Text>
            <Pressable onPress={openForm} style={styles.emptyBtn}>
              <Ionicons name="add" size={20} color="#FFF" />
              <Text style={styles.emptyBtnText}>{tr('أضف أول مكان', 'Add your first place')}</Text>
            </Pressable>
          </View>
        ) : (
          places.map((p) => {
            const meta = metaOf(p.category);
            const cover = p.images?.[0];
            const hasReviews = (p.reviewsCount ?? 0) > 0;
            return (
              <View key={p.id} style={styles.placeCard}>
                {cover ? (
                  <View>
                    <Image source={{ uri: cover }} style={styles.placeCover} />
                    {p.images.length > 1 && (
                      <View style={styles.coverCount}>
                        <Ionicons name="images" size={12} color="#FFF" />
                        <Text style={styles.coverCountText}>{p.images.length}</Text>
                      </View>
                    )}
                  </View>
                ) : (
                  <View style={[styles.placeCoverEmpty, { backgroundColor: `${meta.color}14` }]}>
                    <Ionicons name={meta.icon as any} size={38} color={meta.color} />
                  </View>
                )}

                <View style={styles.placeBody}>
                  <View style={styles.placeTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.placeName, align]} numberOfLines={1}>{p.name}</Text>
                      <View style={[styles.catChip, { backgroundColor: `${meta.color}18` }]}>
                        <Ionicons name={meta.icon as any} size={12} color={meta.color} />
                        <Text style={[styles.catChipText, { color: meta.color }]}>
                          {isArabic ? meta.ar : meta.en}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.actionGroup}>
                      <Pressable onPress={() => openEditForm(p)} style={styles.editBtn} hitSlop={8}>
                        <Ionicons name="create-outline" size={18} color="#2563EB" />
                      </Pressable>
                      <Pressable onPress={() => handleDelete(p)} style={styles.deleteBtn} hitSlop={8}>
                        <Ionicons name="trash-outline" size={18} color="#DC2626" />
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.placeMeta}>
                    <Ionicons name="location-outline" size={15} color={Brand.muted} />
                    <Text style={[styles.placeMetaText, align]} numberOfLines={1}>
                      {p.address || `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`}
                    </Text>
                  </View>

                  {p.workingHours && (
                    <View style={styles.placeMeta}>
                      <Ionicons name="time-outline" size={15} color={Brand.muted} />
                      <Text style={[styles.placeMetaText, align]} numberOfLines={1}>
                        {p.workingHours}
                      </Text>
                    </View>
                  )}

                  {/* ✅ صف التقييم */}
                  <Pressable onPress={() => openReviews(p)} style={styles.ratingRow}>
                    <Ionicons name={hasReviews ? 'star' : 'star-outline'} size={16} color="#F5B301" />
                    <Text style={styles.ratingRowText}>
                      {hasReviews
                        ? `${(p.averageRating ?? 0).toFixed(1)} (${p.reviewsCount})`
                        : tr('لا توجد تقييمات', 'No reviews yet')}
                    </Text>
                    <Ionicons name={isArabic ? 'chevron-back' : 'chevron-forward'} size={16} color={Brand.muted} />
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      {places.length > 0 && (
        <Pressable onPress={openForm} style={[styles.fab, { bottom: insets.bottom + 20 }]}>
          <Ionicons name="add" size={22} color="#FFF" />
          <Text style={styles.fabText}>{tr('مكان جديد', 'New place')}</Text>
        </Pressable>
      )}

      {/* ───── مودال الفورم ───── */}
      <Modal visible={formOpen} animationType="slide" onRequestClose={() => setFormOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalContainer}
        >
          <View style={[styles.modalHeader, { paddingTop: insets.top + 10 }]}>
            <Pressable onPress={() => setFormOpen(false)} hitSlop={10} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={Brand.greenText} />
            </Pressable>
            <Text style={styles.modalTitle}>
              {isEditMode ? tr('تعديل المكان', 'Edit Place') : tr('مكان جديد', 'New place')}
            </Text>
            <View style={{ width: 38 }} />
          </View>

          <ScrollView
            contentContainerStyle={{ padding: 20, paddingBottom: 130 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, align]}>{tr('المعلومات الأساسية', 'Basics')}</Text>

              <Text style={[styles.label, align]}>{tr('اسم المكان', 'Name')}</Text>
              <TextInput
                style={inputStyle('name')} value={name} onChangeText={setName}
                onFocus={() => setFocused('name')} onBlur={() => setFocused(null)}
                placeholderTextColor={Brand.muted}
                placeholder={tr('مثال: مطعم الواحة', 'e.g., Al-Waha Restaurant')}
              />

              <Text style={[styles.label, align]}>{tr('الفئة', 'Category')}</Text>
              <Pressable style={styles.pickerBtn} onPress={() => setCategoryModalOpen(true)}>
                {selectedCategory ? (
                  <>
                    <View style={[styles.pickerIcon, { backgroundColor: `${selectedCategory.color}20` }]}>
                      <Ionicons name={selectedCategory.icon as any} size={18} color={selectedCategory.color} />
                    </View>
                    <Text style={[styles.pickerText, align]}>{isArabic ? selectedCategory.ar : selectedCategory.en}</Text>
                  </>
                ) : (
                  <Text style={[styles.pickerText, styles.placeholder, align]}>{tr('اختر فئة النشاط', 'Choose a category')}</Text>
                )}
                <Ionicons name="chevron-down" size={18} color={Brand.muted} />
              </Pressable>

              <Text style={[styles.label, align]}>{tr('الوصف', 'Description')}</Text>
              <TextInput
                style={inputStyle('desc', styles.textArea)} value={description}
                onChangeText={(t) => setDescription(t.slice(0, DESC_MAX))}
                onFocus={() => setFocused('desc')} onBlur={() => setFocused(null)}
                placeholderTextColor={Brand.muted}
                placeholder={tr('ماذا يقدّم مكانك؟', 'What does your place offer?')}
                multiline textAlignVertical="top"
              />
              <Text style={[styles.counter, { textAlign: isArabic ? 'left' : 'right' }]}>
                {description.length}/{DESC_MAX}
              </Text>
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, align]}>{tr('الموقع', 'Location')}</Text>

              <Pressable style={[styles.mapBtn, coords && styles.mapBtnDone]} onPress={openMapPicker}>
                <View style={[styles.mapBtnIcon, coords && { backgroundColor: Brand.green }]}>
                  <Ionicons name={coords ? 'checkmark' : 'pin'} size={18} color={coords ? '#FFF' : Brand.green} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.mapBtnTitle, align]}>
                    {coords ? tr('تم تحديد الموقع', 'Location set') : tr('حدد الموقع على الخريطة', 'Pin location on map')}
                  </Text>
                  <Text style={[styles.mapBtnSub, align]}>
                    {coords ? `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}` : tr('ابحث عن منطقتك أو حرّك الخريطة', 'Search your area or move the map')}
                  </Text>
                </View>
                <Ionicons name={isArabic ? 'chevron-back' : 'chevron-forward'} size={18} color={Brand.muted} />
              </Pressable>

              <Text style={[styles.label, align]}>{tr('العنوان', 'Address')}</Text>
              <TextInput
                style={inputStyle('addr')} value={address} onChangeText={setAddress}
                onFocus={() => setFocused('addr')} onBlur={() => setFocused(null)}
                placeholderTextColor={Brand.muted}
                placeholder={tr('المدينة، الشارع', 'City, street')}
              />
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, align]}>{tr('التواصل', 'Contact')}</Text>
              <Text style={[styles.label, align]}>{tr('رقم الهاتف', 'Phone')}</Text>
              <View style={[styles.iconInput, focused === 'phone' && styles.inputFocused]}>
                <Ionicons name="call-outline" size={18} color={Brand.muted} />
                <TextInput
                  style={[styles.iconInputField, align]} value={phone} onChangeText={setPhone}
                  onFocus={() => setFocused('phone')} onBlur={() => setFocused(null)}
                  keyboardType="phone-pad" placeholder="0599xxxxxx"
                  placeholderTextColor={Brand.muted} maxLength={15}
                />
              </View>
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, align]}>{tr('مواعيد الدوام', 'Opening hours')}</Text>

              <View style={styles.segment}>
                {([
                  { k: 'none', ar: 'غير محدد', en: 'Not set' },
                  { k: 'custom', ar: 'ساعات محددة', en: 'Set hours' },
                  { k: '24h', ar: '24 ساعة', en: '24 hours' },
                ] as { k: HoursMode; ar: string; en: string }[]).map((s) => {
                  const active = hoursMode === s.k;
                  return (
                    <Pressable
                      key={s.k}
                      onPress={() => setHoursMode(s.k)}
                      style={[styles.segmentItem, active && styles.segmentItemActive]}
                    >
                      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                        {isArabic ? s.ar : s.en}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {hoursMode === 'custom' && (
                <>
                  <Text style={[styles.label, align]}>{tr('أيام العمل', 'Working days')}</Text>
                  <View style={styles.dayRow}>
                    {DAYS.map((d, i) => {
                      const active = openDays.includes(i);
                      return (
                        <Pressable
                          key={d.en}
                          onPress={() => toggleDay(i)}
                          style={[styles.dayChip, active && styles.dayChipActive]}
                        >
                          <Text style={[styles.dayChipText, active && styles.dayChipTextActive]}>
                            {isArabic ? d.sar : d.sen}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
                    {DAY_PRESETS.map((p) => {
                      const active = sameDays(openDays, p.days);
                      return (
                        <Pressable
                          key={p.en}
                          onPress={() => setOpenDays(p.days)}
                          style={[styles.presetChip, active && styles.presetChipActive]}
                        >
                          <Text style={[styles.presetText, active && styles.presetTextActive]}>
                            {isArabic ? p.ar : p.en}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  <Text style={[styles.label, align]}>{tr('ساعات الدوام', 'Hours')}</Text>
                  <View style={styles.timeRow}>
                    <Pressable style={styles.timeBox} onPress={() => setTimePicker('open')}>
                      <Text style={[styles.timeCaption, align]}>{tr('يفتح', 'Opens')}</Text>
                      <View style={styles.timeValueRow}>
                        <Ionicons name="sunny-outline" size={17} color={Brand.green} />
                        <Text style={styles.timeValue}>{fmtTime(openMin, isArabic)}</Text>
                      </View>
                    </Pressable>

                    <Ionicons name={isArabic ? 'arrow-back' : 'arrow-forward'} size={18} color={Brand.muted} />

                    <Pressable style={styles.timeBox} onPress={() => setTimePicker('close')}>
                      <Text style={[styles.timeCaption, align]}>{tr('يغلق', 'Closes')}</Text>
                      <View style={styles.timeValueRow}>
                        <Ionicons name="moon-outline" size={17} color={Brand.green} />
                        <Text style={styles.timeValue}>{fmtTime(closeMin, isArabic)}</Text>
                      </View>
                    </Pressable>
                  </View>
                </>
              )}

              {hoursMode !== 'none' && !!hoursPreview && (
                <View style={styles.hoursPreview}>
                  <Ionicons name="time" size={16} color={Brand.green} />
                  <Text style={[styles.hoursPreviewText, align]}>{hoursPreview}</Text>
                </View>
              )}
            </View>

            <View style={styles.section}>
              <View style={styles.sectionRow}>
                <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>{tr('الصور', 'Photos')}</Text>
                <Text style={styles.sectionHint}>{images.length}/{MAX_IMAGES}</Text>
              </View>
              <Text style={[styles.helper, align]}>
                {tr('الصورة الأولى هي صورة الغلاف.', 'The first photo is used as the cover.')}
              </Text>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }}>
                {images.length < MAX_IMAGES && (
                  <Pressable style={styles.addImgBtn} onPress={pickImages}>
                    <Ionicons name="image-outline" size={26} color={Brand.green} />
                    <Text style={styles.addImgText}>{tr('إضافة', 'Add')}</Text>
                  </Pressable>
                )}
                {images.map((img, idx) => (
                  <View key={`${img.uri}-${idx}`} style={styles.imgWrap}>
                    <Image source={{ uri: img.uri }} style={styles.img} />
                    {idx === 0 && (
                      <View style={styles.coverBadge}>
                        <Text style={styles.coverBadgeText}>{tr('الغلاف', 'Cover')}</Text>
                      </View>
                    )}
                    {img.isExisting && (
                      <View style={styles.existingBadge}>
                        <Ionicons name="checkmark" size={10} color="#FFF" />
                        <Text style={styles.existingBadgeText}>{tr('موجودة', 'Saved')}</Text>
                      </View>
                    )}
                    <Pressable
                      style={styles.imgRemove}
                      onPress={() => setImages((p) => p.filter((_, i) => i !== idx))}
                      hitSlop={6}
                    >
                      <Ionicons name="close" size={14} color="#FFF" />
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            </View>
          </ScrollView>

          <View style={[styles.saveBar, { paddingBottom: insets.bottom + 12 }]}>
            <Pressable
              onPress={handleSave} disabled={saving}
              style={[styles.saveBtn, saving && { opacity: 0.7 }]}
            >
              {saving ? <ActivityIndicator color="#FFF" /> : (
                <>
                  <Ionicons name={isEditMode ? 'save-outline' : 'checkmark-circle'} size={20} color="#FFF" />
                  <Text style={styles.saveBtnText}>
                    {isEditMode
                      ? tr('حفظ التعديلات', 'Save Changes')
                      : tr('حفظ وإضافة للخريطة', 'Save & add to map')}
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ───── مودال اختيار الفئة ───── */}
      <Modal visible={categoryModalOpen} animationType="fade" transparent onRequestClose={() => setCategoryModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={styles.backdrop} onPress={() => setCategoryModalOpen(false)} />
          <View style={[styles.categorySheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{tr('اختر فئة النشاط', 'Choose a category')}</Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.categoryGrid}>
                {CATEGORY_LIST.map((c) => {
                  const meta = CATEGORY_META[c.key];
                  const active = categoryValue === c.value;
                  return (
                    <Pressable
                      key={c.value}
                      style={[styles.categoryTile, active && { borderColor: meta.color, backgroundColor: `${meta.color}12` }]}
                      onPress={() => { setCategoryValue(c.value); setCategoryModalOpen(false); }}
                    >
                      <View style={[styles.categoryIcon, { backgroundColor: `${meta.color}20` }]}>
                        <Ionicons name={meta.icon as any} size={22} color={meta.color} />
                      </View>
                      <Text style={[styles.categoryLabel, active && { color: meta.color }]} numberOfLines={2}>
                        {isArabic ? meta.ar : meta.en}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ───── مودال اختيار الوقت ───── */}
      <Modal visible={timePicker !== null} animationType="fade" transparent onRequestClose={() => setTimePicker(null)}>
        <View style={styles.modalOverlay}>
          <Pressable style={styles.backdrop} onPress={() => setTimePicker(null)} />
          <View style={[styles.timeSheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>
              {timePicker === 'open' ? tr('وقت الفتح', 'Opening time') : tr('وقت الإغلاق', 'Closing time')}
            </Text>
            <ScrollView
              ref={timeScrollRef}
              showsVerticalScrollIndicator={false}
              onLayout={() => {
                const idx = TIME_OPTIONS.indexOf(activeTimeValue);
                timeScrollRef.current?.scrollTo({ y: Math.max(0, idx * TIME_ROW_H - 120), animated: false });
              }}
            >
              {TIME_OPTIONS.map((t) => {
                const active = t === activeTimeValue;
                return (
                  <Pressable
                    key={t}
                    style={[styles.timeOption, active && styles.timeOptionActive]}
                    onPress={() => {
                      if (timePicker === 'open') setOpenMin(t); else setCloseMin(t);
                      setTimePicker(null);
                    }}
                  >
                    <Text style={[styles.timeOptionText, active && styles.timeOptionTextActive]}>
                      {fmtTime(t, isArabic)}
                    </Text>
                    {active && <Ionicons name="checkmark-circle" size={20} color={Brand.green} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ───── ✅ مودال التقييمات ───── */}
      <Modal visible={!!reviewsPlace} transparent animationType="slide" onRequestClose={closeReviews}>
        <View style={styles.modalOverlay}>
          <Pressable style={styles.backdrop} onPress={closeReviews} />
          <View style={[styles.categorySheet, { paddingBottom: insets.bottom + 16, height: '70%', maxHeight: '70%' }]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle} numberOfLines={1}>{reviewsPlace?.name}</Text>

            {reviewsLoading ? (
              <ActivityIndicator color={Brand.green} style={{ marginTop: 30 }} />
            ) : !reviewsData || reviewsData.reviewsCount === 0 ? (
              <View style={styles.noResults}>
                <Ionicons name="star-outline" size={30} color={Brand.muted} />
                <Text style={styles.noResultsText}>
                  {tr('لا توجد تقييمات لمكانك بعد', 'No reviews for your place yet')}
                </Text>
              </View>
            ) : (
              <ScrollView showsVerticalScrollIndicator={false}>
                <View style={styles.ratingSummary}>
                  <Text style={styles.ratingBig}>{reviewsData.averageRating.toFixed(1)}</Text>
                  <Stars value={reviewsData.averageRating} size={20} />
                  <Text style={styles.placeMetaText}>
                    {tr(`${reviewsData.reviewsCount} تقييم`, `${reviewsData.reviewsCount} reviews`)}
                  </Text>
                </View>

                {reviewsData.reviews.map((rv) => (
                  <View key={rv.id} style={styles.reviewItem}>
                    <View style={styles.reviewItemHead}>
                      <Text style={styles.reviewItemName} numberOfLines={1}>{rv.userName}</Text>
                      <Stars value={rv.rating} size={13} />
                    </View>
                    <Text style={styles.reviewItemDate}>{new Date(rv.createdAt).toLocaleDateString()}</Text>
                    {!!rv.comment && <Text style={[styles.reviewItemText, align]}>{rv.comment}</Text>}
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* ───── مودال الخريطة ───── */}
      <Modal visible={mapOpen} animationType="slide" onRequestClose={() => setMapOpen(false)}>
        <View style={styles.mapContainer}>
          <MapView
            ref={mapRef}
            provider={PROVIDER_GOOGLE}
            style={StyleSheet.absoluteFill}
            mapType={mapStyle}
            initialRegion={mapRegion}
            showsUserLocation
            showsMyLocationButton={false}
            showsCompass
            showsBuildings={mapStyle === 'standard' || mapStyle === 'terrain'}
            toolbarEnabled={false}
            onPanDrag={() => {
              if (!dragging) setDragging(true);
              if (showResults) setShowResults(false);
              if (layersOpen) setLayersOpen(false);
            }}
            onRegionChangeComplete={(r) => {
              setDragging(false);
              regionRef.current = r;
              setMapRegion(r);
            }}
          />

          <View pointerEvents="none" style={styles.pinAnchor}>
            <View style={[styles.pinGroup, dragging && styles.pinGroupLifted]}>
              <View style={styles.centerPin}>
                <Ionicons name="storefront" size={20} color="#FFF" />
              </View>
              <View style={styles.pinStem} />
            </View>
            <View style={[styles.pinShadow, dragging && { opacity: 0.12, transform: [{ scale: 0.7 }] }]} />
          </View>

          <View style={[styles.mapTopWrap, { top: insets.top + 10 }]}>
            <View style={styles.searchRow}>
              <Pressable onPress={() => setMapOpen(false)} style={styles.mapRoundBtn} hitSlop={6}>
                <Ionicons name="close" size={22} color={Brand.greenText} />
              </Pressable>

              <View style={styles.searchBox}>
                <Ionicons name="search" size={18} color={Brand.muted} />
                <TextInput
                  style={[styles.searchInput, align]}
                  value={query}
                  onChangeText={(t) => { setQuery(t); if (!t) { setResults([]); setShowResults(false); setSearchDone(false); } }}
                  onSubmitEditing={runSearch}
                  returnKeyType="search"
                  placeholder={tr('ابحث عن مدينة أو قرية أو حي', 'Search a city, village or area')}
                  placeholderTextColor={Brand.muted}
                />
                {searching ? (
                  <ActivityIndicator size="small" color={Brand.green} />
                ) : query.length > 0 ? (
                  <Pressable
                    hitSlop={8}
                    onPress={() => { setQuery(''); setResults([]); setShowResults(false); setSearchDone(false); }}
                  >
                    <Ionicons name="close-circle" size={18} color={Brand.muted} />
                  </Pressable>
                ) : null}
              </View>

              <Pressable
                onPress={() => setLayersOpen((v) => !v)}
                style={[styles.mapRoundBtn, layersOpen && styles.mapRoundBtnActive]}
                hitSlop={6}
              >
                <Ionicons name="layers" size={20} color={layersOpen ? '#FFF' : Brand.greenText} />
              </Pressable>
            </View>

            {showResults && (
              <View style={styles.resultsCard}>
                {results.length > 0 ? (
                  <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                    {results.map((r, i) => (
                      <Pressable
                        key={r.id}
                        style={[styles.resultRow, i < results.length - 1 && styles.resultRowBorder]}
                        onPress={() => pickResult(r)}
                      >
                        <View style={styles.resultIcon}>
                          <Ionicons name="location" size={16} color={Brand.green} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.resultTitle, align]} numberOfLines={1}>{r.title}</Text>
                          {!!r.subtitle && (
                            <Text style={[styles.resultSub, align]} numberOfLines={1}>{r.subtitle}</Text>
                          )}
                        </View>
                      </Pressable>
                    ))}
                  </ScrollView>
                ) : (
                  searchDone && (
                    <View style={styles.noResults}>
                      <Ionicons name="search-outline" size={22} color={Brand.muted} />
                      <Text style={styles.noResultsText}>
                        {tr('ما لقينا نتائج. جرّب كتابة الاسم بطريقة ثانية.', 'No results. Try a different spelling.')}
                      </Text>
                    </View>
                  )
                )}
              </View>
            )}
          </View>

          <View style={[styles.controls, { bottom: insets.bottom + (layersOpen ? 240 : 178) }]}>
            <View style={styles.zoomGroup}>
              <Pressable style={styles.zoomBtn} onPress={() => zoom(0.5)}>
                <Ionicons name="add" size={24} color={Brand.greenText} />
              </Pressable>
              <View style={styles.zoomDivider} />
              <Pressable style={styles.zoomBtn} onPress={() => zoom(2)}>
                <Ionicons name="remove" size={24} color={Brand.greenText} />
              </Pressable>
            </View>

            <Pressable style={styles.ctrlBtn} onPress={goToMyLocation}>
              {locLoading
                ? <ActivityIndicator color={Brand.green} />
                : <Ionicons name="locate" size={22} color={Brand.green} />}
            </Pressable>
          </View>

          {layersOpen && (
            <View style={[styles.layersBar, { bottom: insets.bottom + 178 }]}>
              <View style={styles.layersBarHeader}>
                <Text style={[styles.layersBarTitle, align]}>
                  {tr('نمط الخريطة', 'Map style')}
                </Text>
                <Pressable onPress={() => setLayersOpen(false)} hitSlop={8}>
                  <Ionicons name="close" size={18} color={Brand.muted} />
                </Pressable>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.layersBarRow}
              >
                {MAP_STYLES.map((s) => {
                  const active = mapStyle === s.key;
                  return (
                    <Pressable
                      key={s.key}
                      style={[styles.layerCard, active && styles.layerCardActive]}
                      onPress={() => { setMapStyle(s.key); setLayersOpen(false); }}
                    >
                      <View style={[styles.layerThumb, { backgroundColor: s.bg }]}>
                        <Ionicons name={s.icon as any} size={26} color={s.fg} />
                        <View style={[styles.thumbLine1, { backgroundColor: s.accent }]} />
                        <View style={[styles.thumbLine2, { backgroundColor: s.accent }]} />
                        {active && (
                          <View style={styles.thumbCheck}>
                            <Ionicons name="checkmark" size={12} color="#FFF" />
                          </View>
                        )}
                      </View>
                      <Text style={[styles.layerCardLabel, active && styles.layerCardLabelActive]} numberOfLines={1}>
                        {isArabic ? s.ar : s.en}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}

          <View style={[styles.mapFooter, { paddingBottom: insets.bottom + 16 }]}>
            <View style={styles.coordsRow}>
              <Ionicons name="pin" size={16} color={Brand.green} />
              <Text style={styles.mapCoords}>
                {mapRegion.latitude.toFixed(6)}, {mapRegion.longitude.toFixed(6)}
              </Text>
            </View>
            <Text style={styles.mapHintText}>
              {tr('حرّك الخريطة ليستقر الدبوس على مكان نشاطك', 'Move the map so the pin sits on your business')}
            </Text>
            <Pressable style={styles.mapConfirmBtn} onPress={confirmLocation}>
              <Text style={styles.mapConfirmText}>{tr('تأكيد هذا الموقع', 'Confirm location')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

// ───────────────────────── الأنماط ─────────────────────────

const CARD_SHADOW = Platform.select({
  ios: { shadowColor: '#0F2A1D', shadowOpacity: 0.07, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
  android: { elevation: 2 },
  default: {},
}) as object;

const FLOAT_SHADOW = Platform.select({
  ios: { shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  android: { elevation: 5 },
  default: {},
}) as object;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F7F5' },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingBottom: 14, backgroundColor: '#FFF',
  },
  backButton: {
    width: 42, height: 42, borderRadius: 21, backgroundColor: '#F1F5F2',
    alignItems: 'center', justifyContent: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: Brand.greenText },

  blockedWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  blockedIconRing: {
    width: 112, height: 112, borderRadius: 56, backgroundColor: '#FEF3C7',
    alignItems: 'center', justifyContent: 'center',
  },
  blockedIconInner: {
    width: 80, height: 80, borderRadius: 40, backgroundColor: '#FDE68A',
    alignItems: 'center', justifyContent: 'center',
  },
  blockedTitle: { fontSize: 22, fontWeight: '800', color: Brand.greenText, marginTop: 24 },
  blockedText: { fontSize: 14, color: Brand.muted, textAlign: 'center', marginTop: 10, lineHeight: 22, maxWidth: 320 },
  blockedBtn: { backgroundColor: Brand.green, paddingHorizontal: 28, paddingVertical: 14, borderRadius: 14, marginTop: 28 },
  blockedBtnText: { color: '#FFF', fontWeight: '800', fontSize: 15 },

  summary: {
    flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: Brand.mint,
    borderRadius: 18, padding: 16, marginBottom: 18,
  },
  summaryIcon: {
    width: 46, height: 46, borderRadius: 14, backgroundColor: '#FFF',
    alignItems: 'center', justifyContent: 'center',
  },
  summaryNumber: { fontSize: 24, fontWeight: '900', color: Brand.greenText },
  summaryLabel: { fontSize: 13, color: Brand.muted, marginTop: 1 },

  loadingWrap: { padding: 48, alignItems: 'center' },

  emptyCard: {
    alignItems: 'center', paddingVertical: 44, paddingHorizontal: 28,
    backgroundColor: '#FFF', borderRadius: 24, ...CARD_SHADOW,
  },
  emptyIcon: {
    width: 88, height: 88, borderRadius: 44, backgroundColor: Brand.mint,
    alignItems: 'center', justifyContent: 'center',
  },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: Brand.greenText, marginTop: 18 },
  emptyText: { fontSize: 13, color: Brand.muted, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  emptyBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Brand.green,
    paddingHorizontal: 22, paddingVertical: 13, borderRadius: 14, marginTop: 22,
  },
  emptyBtnText: { color: '#FFF', fontWeight: '800', fontSize: 14 },

  placeCard: { backgroundColor: '#FFF', borderRadius: 22, marginBottom: 16, overflow: 'hidden', ...CARD_SHADOW },
  placeCover: { width: '100%', height: 150 },
  placeCoverEmpty: { width: '100%', height: 96, alignItems: 'center', justifyContent: 'center' },
  coverCount: {
    position: 'absolute', bottom: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10,
  },
  coverCountText: { color: '#FFF', fontSize: 11, fontWeight: '700' },
  placeBody: { padding: 14 },
  placeTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  placeName: { fontSize: 17, fontWeight: '800', color: Brand.greenText },
  catChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start',
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, marginTop: 8,
  },
  catChipText: { fontSize: 12, fontWeight: '700' },

  actionGroup: { flexDirection: 'row', gap: 6 },
  editBtn: {
    width: 36, height: 36, borderRadius: 12, backgroundColor: '#EFF6FF',
    alignItems: 'center', justifyContent: 'center',
  },
  deleteBtn: {
    width: 36, height: 36, borderRadius: 12, backgroundColor: '#FEF2F2',
    alignItems: 'center', justifyContent: 'center',
  },
  placeMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  placeMetaText: { flex: 1, fontSize: 12.5, color: Brand.muted },

  // ✅ التقييمات
  ratingRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, alignSelf: 'flex-start',
    backgroundColor: '#FFFBEB', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12,
  },
  ratingRowText: { fontSize: 13, fontWeight: '800', color: '#92400E' },
  ratingSummary: {
    alignItems: 'center', gap: 4, paddingVertical: 14, marginBottom: 10,
    backgroundColor: '#FFFBEB', borderRadius: 16,
  },
  ratingBig: { fontSize: 36, fontWeight: '900', color: Brand.greenText },
  reviewItem: { backgroundColor: '#F9FBFA', borderRadius: 14, padding: 12, marginBottom: 8 },
  reviewItemHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  reviewItemName: { flex: 1, fontSize: 13.5, fontWeight: '800', color: Brand.greenText },
  reviewItemDate: { fontSize: 11, color: Brand.muted, marginTop: 2 },
  reviewItemText: { fontSize: 13.5, color: Brand.greenText, lineHeight: 20, marginTop: 6 },

  fab: {
    position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: Brand.green, paddingHorizontal: 22, paddingVertical: 14, borderRadius: 30,
    ...Platform.select({
      ios: { shadowColor: Brand.green, shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 8 } },
      android: { elevation: 6 },
      default: {},
    }),
  },
  fabText: { color: '#FFF', fontSize: 15, fontWeight: '800' },

  modalContainer: { flex: 1, backgroundColor: '#F4F7F5' },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingBottom: 14, backgroundColor: '#FFF',
  },
  closeBtn: {
    width: 38, height: 38, borderRadius: 19, backgroundColor: '#F1F5F2',
    alignItems: 'center', justifyContent: 'center',
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: Brand.greenText },

  section: { backgroundColor: '#FFF', borderRadius: 20, padding: 16, marginBottom: 14, ...CARD_SHADOW },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: Brand.greenText, marginBottom: 4 },
  sectionHint: { fontSize: 13, fontWeight: '700', color: Brand.muted },
  helper: { fontSize: 12, color: Brand.muted, marginTop: 4 },

  label: { fontSize: 13, fontWeight: '700', color: Brand.greenText, marginBottom: 7, marginTop: 14 },
  input: {
    backgroundColor: '#F7FAF8', borderWidth: 1.5, borderColor: '#E6EDE8', borderRadius: 14,
    paddingHorizontal: 14, paddingVertical: 13, fontSize: 15, color: Brand.greenText,
  },
  inputFocused: { borderColor: Brand.green, backgroundColor: '#FFF' },
  textArea: { height: 104 },
  counter: { fontSize: 11, color: Brand.muted, marginTop: 6 },

  iconInput: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#F7FAF8',
    borderWidth: 1.5, borderColor: '#E6EDE8', borderRadius: 14, paddingHorizontal: 14,
  },
  iconInputField: { flex: 1, paddingVertical: 13, fontSize: 15, color: Brand.greenText },

  pickerBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#F7FAF8',
    borderWidth: 1.5, borderColor: '#E6EDE8', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 11,
  },
  pickerIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pickerText: { flex: 1, fontSize: 15, color: Brand.greenText, paddingVertical: 2 },
  placeholder: { color: Brand.muted },

  mapBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#F7FAF8',
    borderWidth: 1.5, borderColor: '#E6EDE8', borderStyle: 'dashed', borderRadius: 14,
    padding: 12, marginTop: 12,
  },
  mapBtnDone: { backgroundColor: Brand.mint, borderColor: Brand.green, borderStyle: 'solid' },
  mapBtnIcon: {
    width: 38, height: 38, borderRadius: 12, backgroundColor: Brand.mint,
    alignItems: 'center', justifyContent: 'center',
  },
  mapBtnTitle: { fontSize: 14, fontWeight: '800', color: Brand.greenText },
  mapBtnSub: { fontSize: 12, color: Brand.muted, marginTop: 2 },

  segment: {
    flexDirection: 'row', backgroundColor: '#F1F5F2', borderRadius: 14, padding: 4, marginTop: 12,
  },
  segmentItem: { flex: 1, paddingVertical: 10, borderRadius: 11, alignItems: 'center' },
  segmentItemActive: {
    backgroundColor: '#FFF',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
      android: { elevation: 2 },
      default: {},
    }),
  },
  segmentText: { fontSize: 13, fontWeight: '700', color: Brand.muted },
  segmentTextActive: { color: Brand.green },

  dayRow: { flexDirection: 'row', justifyContent: 'space-between' },
  dayChip: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#F1F5F2',
    alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'transparent',
  },
  dayChipActive: { backgroundColor: Brand.green },
  dayChipText: { fontSize: 12, fontWeight: '800', color: Brand.muted },
  dayChipTextActive: { color: '#FFF' },

  presetChip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#F7FAF8',
    borderWidth: 1.5, borderColor: '#E6EDE8', marginRight: 8,
  },
  presetChipActive: { backgroundColor: Brand.mint, borderColor: Brand.green },
  presetText: { fontSize: 12.5, fontWeight: '700', color: Brand.muted },
  presetTextActive: { color: Brand.green },

  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  timeBox: {
    flex: 1, backgroundColor: '#F7FAF8', borderWidth: 1.5, borderColor: '#E6EDE8',
    borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11,
  },
  timeCaption: { fontSize: 11.5, color: Brand.muted, fontWeight: '700', marginBottom: 4 },
  timeValueRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  timeValue: { fontSize: 16, fontWeight: '800', color: Brand.greenText },

  hoursPreview: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Brand.mint,
    borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginTop: 14,
  },
  hoursPreviewText: { flex: 1, fontSize: 13, fontWeight: '700', color: Brand.greenText },

  addImgBtn: {
    width: 92, height: 92, borderRadius: 14, backgroundColor: Brand.mint, borderWidth: 1.5,
    borderColor: Brand.green, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center',
    marginRight: 10, gap: 4,
  },
  addImgText: { fontSize: 12, fontWeight: '700', color: Brand.green },
  imgWrap: { position: 'relative', marginRight: 10 },
  img: { width: 92, height: 92, borderRadius: 14 },
  coverBadge: {
    position: 'absolute', bottom: 6, left: 6, backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8,
  },
  coverBadgeText: { color: '#FFF', fontSize: 10, fontWeight: '700' },

  existingBadge: {
    position: 'absolute', bottom: 6, right: 6, flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: 'rgba(37, 99, 235, 0.85)', paddingHorizontal: 6, paddingVertical: 3, borderRadius: 8,
  },
  existingBadgeText: { color: '#FFF', fontSize: 9, fontWeight: '700' },

  imgRemove: {
    position: 'absolute', top: -6, right: -6, width: 24, height: 24, borderRadius: 12,
    backgroundColor: '#EF4444', alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#FFF',
  },

  saveBar: {
    position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#FFF',
    paddingHorizontal: 20, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E6EDE8',
  },
  saveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: Brand.green, paddingVertical: 16, borderRadius: 16,
  },
  saveBtnText: { color: '#FFF', fontSize: 16, fontWeight: '800' },

  mapContainer: { flex: 1, backgroundColor: '#FFF' },
  mapTopWrap: { position: 'absolute', left: 16, right: 16, zIndex: 10 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mapRoundBtn: {
    width: 46, height: 46, borderRadius: 23, backgroundColor: '#FFF',
    alignItems: 'center', justifyContent: 'center', ...FLOAT_SHADOW,
  },
  mapRoundBtnActive: { backgroundColor: Brand.green },
  searchBox: {
    flex: 1, height: 46, flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#FFF', borderRadius: 23, paddingHorizontal: 14, ...FLOAT_SHADOW,
  },
  searchInput: { flex: 1, fontSize: 14, color: Brand.greenText, paddingVertical: 0 },

  resultsCard: {
    marginTop: 8, backgroundColor: '#FFF', borderRadius: 18, maxHeight: 290,
    overflow: 'hidden', ...FLOAT_SHADOW,
  },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  resultRowBorder: { borderBottomWidth: 1, borderBottomColor: '#EEF2EF' },
  resultIcon: {
    width: 34, height: 34, borderRadius: 17, backgroundColor: Brand.mint,
    alignItems: 'center', justifyContent: 'center',
  },
  resultTitle: { fontSize: 14.5, fontWeight: '800', color: Brand.greenText },
  resultSub: { fontSize: 12, color: Brand.muted, marginTop: 2 },
  noResults: { alignItems: 'center', gap: 8, paddingVertical: 22, paddingHorizontal: 16 },
  noResultsText: { fontSize: 13, color: Brand.muted, textAlign: 'center' },

  pinAnchor: { position: 'absolute', left: 0, right: 0, top: '50%', alignItems: 'center' },
  pinGroup: { alignItems: 'center', transform: [{ translateY: -58 }] },
  pinGroupLifted: { transform: [{ translateY: -72 }] },
  centerPin: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: Brand.green, alignItems: 'center',
    justifyContent: 'center', borderWidth: 3, borderColor: '#FFF', elevation: 6,
  },
  pinStem: { width: 3, height: 14, backgroundColor: Brand.green, borderRadius: 2 },
  pinShadow: {
    position: 'absolute', top: -3, width: 14, height: 6, borderRadius: 7, backgroundColor: 'rgba(0,0,0,0.3)',
  },

  controls: { position: 'absolute', right: 16, alignItems: 'center', gap: 10 },
  ctrlBtn: {
    width: 46, height: 46, borderRadius: 23, backgroundColor: '#FFF',
    alignItems: 'center', justifyContent: 'center', ...FLOAT_SHADOW,
  },
  zoomGroup: { backgroundColor: '#FFF', borderRadius: 23, overflow: 'hidden', ...FLOAT_SHADOW },
  zoomBtn: { width: 46, height: 44, alignItems: 'center', justifyContent: 'center' },
  zoomDivider: { height: 1, backgroundColor: '#E6EDE8', marginHorizontal: 10 },

  layersBar: {
    position: 'absolute', left: 16, right: 16, backgroundColor: '#FFF', borderRadius: 22,
    padding: 14, ...FLOAT_SHADOW,
  },
  layersBarHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12,
  },
  layersBarTitle: { fontSize: 15, fontWeight: '800', color: Brand.greenText },
  layersBarRow: { gap: 10, paddingRight: 4 },
  layerCard: {
    alignItems: 'center', gap: 6, width: 92, padding: 6, borderRadius: 14,
    borderWidth: 2, borderColor: 'transparent', backgroundColor: '#FAFCFB',
  },
  layerCardActive: { borderColor: Brand.green, backgroundColor: Brand.mint },
  layerThumb: {
    width: '100%', height: 64, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbLine1: {
    position: 'absolute', width: '80%', height: 3, borderRadius: 2, top: 20, left: 10, opacity: 0.6,
  },
  thumbLine2: {
    position: 'absolute', width: 3, height: '70%', borderRadius: 2, top: 10, left: 30, opacity: 0.5,
  },
  thumbCheck: {
    position: 'absolute', top: 6, right: 6, width: 20, height: 20, borderRadius: 10,
    backgroundColor: Brand.green, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#FFF',
  },
  layerCardLabel: { fontSize: 11.5, fontWeight: '700', color: Brand.muted },
  layerCardLabelActive: { color: Brand.green },

  mapFooter: {
    position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#FFF',
    borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingTop: 18, paddingHorizontal: 20, gap: 10,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 16, shadowOffset: { width: 0, height: -4 } },
      android: { elevation: 12 },
      default: {},
    }),
  },
  coordsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  mapCoords: { fontSize: 13, color: Brand.greenText, fontWeight: '700', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  mapHintText: { fontSize: 12, color: Brand.muted, textAlign: 'center' },
  mapConfirmBtn: { backgroundColor: Brand.green, paddingVertical: 15, borderRadius: 16, alignItems: 'center', marginTop: 4 },
  mapConfirmText: { color: '#FFF', fontSize: 16, fontWeight: '800' },

  modalOverlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheetHandle: { alignSelf: 'center', width: 42, height: 5, borderRadius: 3, backgroundColor: '#D9E2DC', marginBottom: 14 },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: Brand.greenText, marginBottom: 14, textAlign: 'center' },

  categorySheet: {
    backgroundColor: '#FFF', borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingHorizontal: 16, paddingTop: 10, maxHeight: '78%',
  },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 8 },
  categoryTile: {
    width: '31.5%', alignItems: 'center', gap: 8, paddingVertical: 14, paddingHorizontal: 6,
    borderRadius: 16, borderWidth: 1.5, borderColor: '#EDF1EE', backgroundColor: '#FAFCFB',
  },
  categoryIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  categoryLabel: { fontSize: 12, fontWeight: '700', color: Brand.greenText, textAlign: 'center' },

  timeSheet: {
    backgroundColor: '#FFF', borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingHorizontal: 16, paddingTop: 10, height: '60%',
  },
  timeOption: {
    height: TIME_ROW_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, borderRadius: 14,
  },
  timeOptionActive: { backgroundColor: Brand.mint },
  timeOptionText: { fontSize: 16, fontWeight: '600', color: Brand.greenText },
  timeOptionTextActive: { fontWeight: '800', color: Brand.green },
});