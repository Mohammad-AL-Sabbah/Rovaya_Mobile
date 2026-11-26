import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import * as SecureStore from 'expo-secure-store';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Brand } from '@/constants/brand';
import { Coord, PALESTINE_CITIES, geocodePlace, isInPalestine, normalizeCoord } from '@/api/maps';

const BACKEND_URL = 'https://rovayabackend.runasp.net';
const FALLBACK: Coord = { latitude: 31.9038, longitude: 35.2034 };

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type ActType = 'visit' | 'food';

type StagedAdd = {
  tempId: string;
  dayNumber: number;
  name: string;
  type: ActType;
  cost: number;
  coord: Coord;
};

async function getStoredToken(): Promise<string | null> {
  const candidateKeys = ['rovaya.accessToken', 'accessToken', 'token', 'userToken', 'rovaya.token'];
  for (const key of candidateKeys) {
    try {
      const value = await SecureStore.getItemAsync(key);
      if (value && typeof value === 'string' && value.length > 10) return value;
    } catch {
      /* تجاهل */
    }
  }
  return null;
}

/** عدد الأشخاص: من الخطة، أو يُستنتج من daily_cost ÷ مجموع التكاليف (نفس منطق السيرفر) */
function inferPeople(plan: any): number {
  const p = Number(plan?.number_of_people);
  if (Number.isFinite(p) && p > 0) return Math.round(p);
  for (const d of plan?.days ?? []) {
    const per = (d.activities ?? []).reduce((s: number, a: any) => s + (Number(a.cost_per_person) || 0), 0);
    const daily = Number(d.daily_cost) || 0;
    if (per > 0 && daily > 0) return Math.max(Math.round(daily / per), 1);
  }
  return 1;
}

export default function UpdateTripScreen() {
  const { i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const isArabic = !!i18n.language?.startsWith('ar');
  const tr = (ar: string, en: string) => (isArabic ? ar : en);
  const pick = (ar?: string, en?: string) => (isArabic ? ar || en || '' : en || ar || '');

  const params = useLocalSearchParams<{ tripId?: string; tripData?: string }>();
  const tripId = Number(params.tripId);

  const initialPlan = useMemo(() => {
    try {
      return params.tripData ? JSON.parse(params.tripData) : null;
    } catch {
      return null;
    }
  }, [params.tripData]);

  const [plan, setPlan] = useState<any>(initialPlan);
  const days: any[] = plan?.days ?? [];
  const people = useMemo(() => inferPeople(plan), [plan]);

  // ───── التعديلات المؤجلة (تُرسل عند الحفظ) ─────
  const [removed, setRemoved] = useState<Record<string, boolean>>({});
  const [adds, setAdds] = useState<StagedAdd[]>([]);
  const [saving, setSaving] = useState(false);

  // ───── نموذج إضافة مكان ─────
  const [formDay, setFormDay] = useState<number>(days[0]?.day_number ?? 1);
  const [formCity, setFormCity] = useState('');
  const [formName, setFormName] = useState('');
  const [formCost, setFormCost] = useState('');
  const [formType, setFormType] = useState<ActType>('visit');
  const [pin, setPin] = useState<Coord | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoNote, setGeoNote] = useState<'' | 'found' | 'approx' | 'notfound'>('');
  const [pickerOpen, setPickerOpen] = useState(false);

  const dayOf = useCallback((n: number) => days.find((d) => d.day_number === n), [days]);

  // المدينة الافتراضية = مدينة اليوم المختار
  useEffect(() => {
    const d = dayOf(formDay);
    if (d) setFormCity(pick(d.city, d.city_en));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formDay, isArabic]);

  const changesCount = Object.values(removed).filter(Boolean).length + adds.length;

  // التكلفة التقديرية بعد التعديلات
  const estTotal = useMemo(() => {
    let perPerson = 0;
    days.forEach((d) =>
      (d.activities ?? []).forEach((a: any, i: number) => {
        if (!removed[`${d.day_number}:${i}`]) perPerson += Number(a.cost_per_person) || 0;
      })
    );
    adds.forEach((a) => (perPerson += a.cost));
    return Math.round(perPerson * people * 100) / 100;
  }, [days, removed, adds, people]);

  // أماكن اليوم المختار (للسياق على الخريطة)
  const contextStops = useMemo(() => {
    const d = dayOf(formDay);
    const out: Coord[] = [];
    (d?.activities ?? []).forEach((a: any) => {
      const c = normalizeCoord(a.latitude, a.longitude);
      if (c) out.push(c);
    });
    return out;
  }, [dayOf, formDay]);

  const pickerCenter = useMemo<Coord>(() => {
    if (pin) return pin;
    const city = formCity.trim();
    if (PALESTINE_CITIES[city]) return PALESTINE_CITIES[city];
    if (contextStops.length) {
      return {
        latitude: contextStops.reduce((s, p) => s + p.latitude, 0) / contextStops.length,
        longitude: contextStops.reduce((s, p) => s + p.longitude, 0) / contextStops.length,
      };
    }
    return FALLBACK;
  }, [pin, formCity, contextStops]);

  // ───── أدوات ─────
  const typeIcon = (type: string): IconName =>
    type === 'food' || type === 'meal' ? 'restaurant-outline' : type === 'visit' ? 'eye-outline' : 'star-outline';

  const toggleRemove = (dayNumber: number, index: number) => {
    const key = `${dayNumber}:${index}`;
    setRemoved((p) => ({ ...p, [key]: !p[key] }));
  };

  const goBack = () => {
    if (changesCount === 0) {
      router.back();
      return;
    }
    Alert.alert(
      tr('تجاهل التعديلات؟', 'Discard changes?'),
      tr('لديك تعديلات غير محفوظة.', 'You have unsaved changes.'),
      [
        { text: tr('البقاء', 'Stay'), style: 'cancel' },
        { text: tr('تجاهل', 'Discard'), style: 'destructive', onPress: () => router.back() },
      ]
    );
  };

  // ───── تحديد موقع المكان ─────
  const locate = async () => {
    const name = formName.trim();
    if (!name) {
      Alert.alert(tr('تنبيه', 'Alert'), tr('اكتب اسم المكان أولًا', 'Enter the place name first'));
      return;
    }
    setGeoLoading(true);
    setGeoNote('');
    try {
      const g = await geocodePlace(name, formCity.trim() || undefined);
      if (g && isInPalestine(g)) {
        setPin({ latitude: g.latitude, longitude: g.longitude });
        setGeoNote(g.partial ? 'approx' : 'found');
      } else {
        setPin(null);
        setGeoNote('notfound');
      }
    } catch {
      setPin(null);
      setGeoNote('notfound');
    } finally {
      setGeoLoading(false);
      setPickerOpen(true);
    }
  };

  const confirmPin = () => {
    if (!pin) return;
    if (!isInPalestine(pin)) {
      Alert.alert(tr('موقع غير صالح', 'Invalid location'), tr('اختر موقعًا داخل فلسطين.', 'Pick a location inside Palestine.'));
      return;
    }
    setPickerOpen(false);
  };

  const stageAdd = () => {
    const name = formName.trim();
    if (!name) {
      Alert.alert(tr('تنبيه', 'Alert'), tr('اكتب اسم المكان', 'Enter the place name'));
      return;
    }
    if (!pin) {
      Alert.alert(tr('تنبيه', 'Alert'), tr('حدّد موقع المكان على الخريطة أولًا', 'Locate the place on the map first'));
      return;
    }
    const cost = Math.max(parseFloat(formCost) || 0, 0);
    setAdds((p) => [
      ...p,
      { tempId: `${Date.now()}-${p.length}`, dayNumber: formDay, name, type: formType, cost, coord: pin },
    ]);
    setFormName('');
    setFormCost('');
    setPin(null);
    setGeoNote('');
  };

  // ───── الحفظ ─────
  const save = async () => {
    if (changesCount === 0) return;

    const ops: any[] = [];

    // الحذف أولًا: يوم تصاعدي، وداخل اليوم من الأكبر للأصغر حتى لا تتغير الأرقام
    Object.keys(removed)
      .filter((k) => removed[k])
      .map((k) => {
        const [d, i] = k.split(':').map(Number);
        return { d, i };
      })
      .sort((a, b) => a.d - b.d || b.i - a.i)
      .forEach((r) => ops.push({ type: 'remove_activity', day_number: r.d, activity_index: r.i }));

    adds.forEach((a) =>
      ops.push({
        type: 'add_activity',
        day_number: a.dayNumber,
        activity: {
          place_name: a.name,
          place_name_en: a.name,
          latitude: a.coord.latitude,
          longitude: a.coord.longitude,
          activity_type: a.type,
          cost_per_person: a.cost,
        },
      })
    );

    setSaving(true);
    try {
      const token = await getStoredToken();
      if (!token) {
        Alert.alert(tr('غير مسجل الدخول', 'Not Logged In'), tr('يرجى تسجيل الدخول أولاً', 'Please login first'));
        return;
      }

      const res = await fetch(`${BACKEND_URL}/api/Customer/update-trip/${tripId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ operations: ops, number_of_people: people }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success) {
        throw new Error(data?.message || `HTTP ${res.status}`);
      }

      if (data.plan) setPlan(data.plan);
      setRemoved({});
      setAdds([]);

      Alert.alert(tr('تم بنجاح', 'Success'), tr('تم تحديث الرحلة.', 'Your trip was updated.'), [
        { text: tr('حسنًا', 'OK'), onPress: () => router.back() },
      ]);
    } catch (e: any) {
      Alert.alert(tr('تعذّر الحفظ', "Couldn't save"), String(e?.message ?? e));
    } finally {
      setSaving(false);
    }
  };

  // ───── حالة خطأ ─────
  if (!plan || !Number.isInteger(tripId) || tripId <= 0) {
    return (
      <View style={[styles.errorWrap, { paddingTop: insets.top + 60 }]}>
        <Ionicons name="alert-circle-outline" size={48} color={Brand.muted} />
        <Text style={styles.errorText}>{tr('بيانات الرحلة غير صالحة.', 'Invalid trip data.')}</Text>
        <Pressable onPress={() => router.back()} style={styles.errorBtn}>
          <Text style={styles.errorBtnText}>{tr('العودة', 'Go back')}</Text>
        </Pressable>
      </View>
    );
  }

  const noteText =
    geoNote === 'found'
      ? tr('تم العثور على المكان. تأكد من الدبوس على الخريطة.', 'Place found. Check the pin on the map.')
      : geoNote === 'approx'
      ? tr('موقع تقريبي. حرّك الدبوس إلى المكان الصحيح.', 'Approximate location. Drag the pin to the right spot.')
      : geoNote === 'notfound'
      ? tr('لم نجد المكان. اضغط على الخريطة لوضع الدبوس.', "We couldn't find it. Tap the map to drop the pin.")
      : '';

  return (
    <View style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        {/* الشريط العلوي */}
        <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
          <Pressable onPress={goBack} style={styles.backBtn}>
            <Ionicons name={isArabic ? 'arrow-forward' : 'arrow-back'} size={24} color={Brand.green} />
          </Pressable>
          <Text style={styles.topTitle}>{tr('تعديل الرحلة', 'Update trip')}</Text>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 150, gap: 14 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.tripName}>{pick(plan.trip_title, plan.trip_title_en)}</Text>

          <View style={styles.hintBox}>
            <Ionicons name="information-circle-outline" size={18} color="#8B6914" />
            <Text style={styles.hintText}>
              {tr(
                'احذف الأماكن التي لا تريدها أو أضف أماكنك. المكان الجديد يُضاف في نهاية اليوم المختار بعد آخر نشاط، ولا تُحفظ التعديلات إلا عند الضغط على "حفظ".',
                'Remove places you don’t want or add your own. A new place is added at the end of the chosen day, and nothing is saved until you tap “Save”.'
              )}
            </Text>
          </View>

          {/* ───── خطة الرحلة الحالية ───── */}
          {days.map((day: any, dayIndex: number) => {
            const dayAdds = adds.filter((a) => a.dayNumber === day.day_number);
            return (
              <View key={dayIndex} style={styles.dayCard}>
                <View style={styles.dayHeader}>
                  <View style={styles.dayBadge}>
                    <Text style={styles.dayBadgeText}>{day.day_number}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.dayTitle} numberOfLines={2}>
                      {pick(day.theme, day.theme_en)}
                    </Text>
                    <Text style={styles.daySub}>{pick(day.city, day.city_en)}</Text>
                  </View>
                </View>

                {(day.activities ?? []).map((a: any, i: number) => {
                  const isRemoved = !!removed[`${day.day_number}:${i}`];
                  return (
                    <View key={i} style={[styles.actRow, isRemoved && styles.actRowRemoved]}>
                      <View style={styles.actTimeCol}>
                        <Text style={styles.actTime}>{a.time}</Text>
                        <Text style={styles.actTimeEnd}>{a.end_time}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={styles.actTypeRow}>
                          <Ionicons name={typeIcon(a.activity_type)} size={13} color={Brand.green} />
                          {a.is_custom && <Text style={styles.customTag}>{tr('أضفته أنت', 'Added by you')}</Text>}
                        </View>
                        <Text style={[styles.actName, isRemoved && styles.strike]} numberOfLines={2}>
                          {pick(a.place_name, a.place_name_en)}
                        </Text>
                        <Text style={styles.actCost}>${a.cost_per_person}</Text>
                      </View>
                      <Pressable
                        onPress={() => toggleRemove(day.day_number, i)}
                        hitSlop={8}
                        style={[styles.actBtn, isRemoved ? styles.undoBtn : styles.trashBtn]}
                      >
                        <Ionicons
                          name={isRemoved ? 'arrow-undo' : 'trash-outline'}
                          size={18}
                          color={isRemoved ? Brand.green : '#E74C3C'}
                        />
                      </Pressable>
                    </View>
                  );
                })}

                {/* الأماكن الجديدة المؤجلة لهذا اليوم */}
                {dayAdds.map((a) => (
                  <View key={a.tempId} style={[styles.actRow, styles.actRowNew]}>
                    <View style={styles.newBadge}>
                      <Text style={styles.newBadgeText}>{tr('جديد', 'NEW')}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.actName} numberOfLines={2}>
                        {a.name}
                      </Text>
                      <Text style={styles.actCost}>
                        ${a.cost} • {tr('سيُضاف في نهاية اليوم', 'Will be added at end of day')}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => setAdds((p) => p.filter((x) => x.tempId !== a.tempId))}
                      hitSlop={8}
                      style={[styles.actBtn, styles.trashBtn]}
                    >
                      <Ionicons name="close" size={18} color="#E74C3C" />
                    </Pressable>
                  </View>
                ))}
              </View>
            );
          })}

          {/* ───── إضافة مكان ───── */}
          <View style={styles.formCard}>
            <View style={styles.formHeader}>
              <View style={styles.formIcon}>
                <Ionicons name="add" size={20} color={Brand.white} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.formTitle}>{tr('أضف مكانًا من عندك', 'Add your own place')}</Text>
                <Text style={styles.formSub}>{tr('سنحدد موقعه على الخريطة', "We'll locate it on the map")}</Text>
              </View>
            </View>

            <Text style={styles.label}>{tr('اليوم', 'Day')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {days.map((d: any) => {
                const active = formDay === d.day_number;
                return (
                  <Pressable
                    key={d.day_number}
                    onPress={() => setFormDay(d.day_number)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {tr(`اليوم ${d.day_number}`, `Day ${d.day_number}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={styles.label}>{tr('نوع المكان', 'Type')}</Text>
            <View style={styles.row}>
              {(['visit', 'food'] as ActType[]).map((t) => {
                const active = formType === t;
                return (
                  <Pressable key={t} onPress={() => setFormType(t)} style={[styles.chip, active && styles.chipActive]}>
                    <Ionicons name={typeIcon(t)} size={15} color={active ? Brand.white : Brand.green} />
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {t === 'visit' ? tr('زيارة', 'Visit') : tr('طعام', 'Food')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>{tr('المدينة', 'City')}</Text>
            <TextInput
              style={styles.input}
              value={formCity}
              onChangeText={setFormCity}
              placeholder={tr('مثال: نابلس', 'e.g. Nablus')}
              placeholderTextColor={Brand.muted}
            />

            <Text style={styles.label}>{tr('اسم المكان', 'Place name')}</Text>
            <TextInput
              style={styles.input}
              value={formName}
              onChangeText={(v) => {
                setFormName(v);
                if (pin) {
                  setPin(null);
                  setGeoNote('');
                }
              }}
              placeholder={tr('مثال: مطعم الأقصى', 'e.g. Al-Aqsa Restaurant')}
              placeholderTextColor={Brand.muted}
            />

            <Text style={styles.label}>{tr('التكلفة للشخص (دولار) - اختياري', 'Cost per person (USD) - optional')}</Text>
            <TextInput
              style={styles.input}
              value={formCost}
              onChangeText={(v) => setFormCost(v.replace(/[^0-9.]/g, ''))}
              keyboardType="numeric"
              placeholder="0"
              placeholderTextColor={Brand.muted}
            />

            {/* الموقع */}
            <View style={[styles.locRow, pin ? styles.locRowOk : null]}>
              <Ionicons
                name={pin ? 'checkmark-circle' : 'location-outline'}
                size={20}
                color={pin ? Brand.green : Brand.muted}
              />
              <Text style={[styles.locText, pin ? { color: Brand.green } : null]} numberOfLines={2}>
                {pin
                  ? `${tr('تم تحديد الموقع', 'Location set')} (${pin.latitude.toFixed(4)}, ${pin.longitude.toFixed(4)})`
                  : tr('لم يُحدَّد الموقع بعد', 'Location not set yet')}
              </Text>
            </View>

            <View style={styles.row}>
              <Pressable onPress={locate} disabled={geoLoading} style={[styles.secondaryBtn, { flex: 1 }]}>
                {geoLoading ? (
                  <ActivityIndicator size="small" color={Brand.green} />
                ) : (
                  <>
                    <Ionicons name="search" size={18} color={Brand.green} />
                    <Text style={styles.secondaryBtnText}>
                      {pin ? tr('بحث من جديد', 'Search again') : tr('حدّد على الخريطة', 'Locate on map')}
                    </Text>
                  </>
                )}
              </Pressable>
              {pin && (
                <Pressable onPress={() => setPickerOpen(true)} style={[styles.secondaryBtn, { flex: 1 }]}>
                  <Ionicons name="pin-outline" size={18} color={Brand.green} />
                  <Text style={styles.secondaryBtnText}>{tr('عدّل الدبوس', 'Adjust pin')}</Text>
                </Pressable>
              )}
            </View>

            <Pressable
              onPress={stageAdd}
              disabled={!pin || !formName.trim()}
              style={[styles.addBtn, (!pin || !formName.trim()) && { opacity: 0.5 }]}
            >
              <Ionicons name="add-circle-outline" size={20} color={Brand.white} />
              <Text style={styles.addBtnText}>
                {tr(`أضف إلى اليوم ${formDay}`, `Add to Day ${formDay}`)}
              </Text>
            </Pressable>
          </View>
        </ScrollView>

        {/* ───── شريط الحفظ ───── */}
        <View style={[styles.saveBar, { paddingBottom: insets.bottom + 12 }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.saveTitle}>
              {changesCount > 0
                ? tr(`${changesCount} تعديلات`, `${changesCount} changes`)
                : tr('لا توجد تعديلات', 'No changes yet')}
            </Text>
            <Text style={styles.saveSub}>
              {tr('التكلفة التقديرية', 'Estimated cost')}: ~${estTotal}
            </Text>
          </View>
          <Pressable
            onPress={save}
            disabled={changesCount === 0 || saving}
            style={[styles.saveBtn, (changesCount === 0 || saving) && { opacity: 0.5 }]}
          >
            {saving ? (
              <ActivityIndicator size="small" color={Brand.white} />
            ) : (
              <>
                <Ionicons name="checkmark" size={20} color={Brand.white} />
                <Text style={styles.saveBtnText}>{tr('حفظ', 'Save')}</Text>
              </>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {/* ───── منتقي الموقع (طبقة فوق الشاشة، بدون Modal لتجنب مشاكل الخريطة) ───── */}
      {pickerOpen && (
        <View style={[StyleSheet.absoluteFill, styles.picker]}>
          <MapView
            provider={PROVIDER_GOOGLE}
            style={StyleSheet.absoluteFill}
            initialRegion={{
              ...pickerCenter,
              latitudeDelta: pin ? 0.01 : 0.08,
              longitudeDelta: pin ? 0.01 : 0.08,
            }}
            toolbarEnabled={false}
            showsCompass={false}
            onPress={(e) => setPin(e.nativeEvent.coordinate)}
          >
            {contextStops.map((c, i) => (
              <Marker key={`ctx-${i}`} coordinate={c} pinColor="#94A3B8" />
            ))}
            {pin && (
              <Marker
                coordinate={pin}
                draggable
                pinColor={Brand.green}
                onDragEnd={(e) => setPin(e.nativeEvent.coordinate)}
              />
            )}
          </MapView>

          <View style={[styles.pickerTop, { paddingTop: insets.top + 10 }]} pointerEvents="box-none">
            <Pressable onPress={() => setPickerOpen(false)} style={styles.pickerClose}>
              <Ionicons name="close" size={22} color="#FFF" />
            </Pressable>
            <View style={styles.pickerTitlePill}>
              <Text style={styles.pickerTitleText} numberOfLines={1}>
                {formName.trim() || tr('حدّد الموقع', 'Pick the location')}
              </Text>
            </View>
            <View style={{ width: 44 }} />
          </View>

          <View style={[styles.pickerBottom, { paddingBottom: insets.bottom + 14 }]}>
            {!!noteText && <Text style={styles.pickerNote}>{noteText}</Text>}
            <Text style={styles.pickerHint}>
              {tr('اضغط على الخريطة أو اسحب الدبوس لتحديد الموقع بدقة.', 'Tap the map or drag the pin to set the exact spot.')}
            </Text>
            <Pressable
              onPress={confirmPin}
              disabled={!pin}
              style={[styles.confirmBtn, !pin && { opacity: 0.5 }]}
            >
              <Ionicons name="checkmark-circle" size={20} color={Brand.white} />
              <Text style={styles.confirmBtnText}>{tr('تأكيد الموقع', 'Confirm location')}</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F8F6' },

  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 12,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: Brand.line,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontSize: 19, fontWeight: '900', color: Brand.greenText },

  tripName: { fontSize: 18, fontWeight: '900', color: Brand.greenText },
  hintBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FFF8E7',
    padding: 12,
    borderRadius: 14,
  },
  hintText: { flex: 1, fontSize: 12.5, color: '#8B6914', lineHeight: 19, fontWeight: '600' },

  dayCard: {
    backgroundColor: Brand.white,
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: Brand.line,
    gap: 8,
  },
  dayHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  dayBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Brand.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayBadgeText: { color: Brand.white, fontSize: 16, fontWeight: '900' },
  dayTitle: { fontSize: 15, fontWeight: '800', color: Brand.greenText },
  daySub: { fontSize: 12, color: Brand.muted, fontWeight: '600', marginTop: 2 },

  actRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F9FBFA',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E8EDE9',
  },
  actRowRemoved: { opacity: 0.55, backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  actRowNew: { backgroundColor: '#F0F9F3', borderColor: Brand.green },
  actTimeCol: { width: 48, alignItems: 'center', gap: 2 },
  actTime: { fontSize: 13, fontWeight: '800', color: Brand.green },
  actTimeEnd: { fontSize: 10.5, color: Brand.muted },
  actTypeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  customTag: { fontSize: 10.5, fontWeight: '800', color: Brand.gold },
  actName: { fontSize: 14, fontWeight: '800', color: Brand.greenText },
  strike: { textDecorationLine: 'line-through' },
  actCost: { fontSize: 12, fontWeight: '700', color: Brand.gold, marginTop: 3 },
  actBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  trashBtn: { backgroundColor: '#FFF0F0' },
  undoBtn: { backgroundColor: Brand.mint },
  newBadge: { backgroundColor: Brand.green, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  newBadgeText: { color: Brand.white, fontSize: 10.5, fontWeight: '900' },

  // نموذج الإضافة
  formCard: {
    backgroundColor: Brand.white,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: Brand.line,
    gap: 10,
  },
  formHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  formIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Brand.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formTitle: { fontSize: 16, fontWeight: '900', color: Brand.greenText },
  formSub: { fontSize: 12, color: Brand.muted, fontWeight: '600', marginTop: 2 },
  label: { fontSize: 13, fontWeight: '800', color: Brand.greenText, marginTop: 4 },
  row: { flexDirection: 'row', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: '#F4F8F5',
    borderWidth: 1,
    borderColor: Brand.line,
  },
  chipActive: { backgroundColor: Brand.green, borderColor: Brand.green },
  chipText: { fontSize: 13.5, fontWeight: '700', color: Brand.greenText },
  chipTextActive: { color: Brand.white },
  input: {
    backgroundColor: '#F4F8F5',
    borderWidth: 1,
    borderColor: Brand.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: Brand.greenText,
  },
  locRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F4F8F5',
    borderRadius: 12,
    padding: 12,
    marginTop: 4,
  },
  locRowOk: { backgroundColor: Brand.mint },
  locText: { flex: 1, fontSize: 13, fontWeight: '700', color: Brand.muted },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: 12,
    backgroundColor: Brand.mint,
    borderWidth: 1,
    borderColor: Brand.green,
  },
  secondaryBtnText: { fontSize: 13.5, fontWeight: '800', color: Brand.green },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 14,
    backgroundColor: Brand.green,
    marginTop: 6,
  },
  addBtnText: { color: Brand.white, fontSize: 15, fontWeight: '800' },

  // شريط الحفظ
  saveBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: '#FFF',
    borderTopWidth: 1,
    borderTopColor: Brand.line,
    elevation: 14,
  },
  saveTitle: { fontSize: 15, fontWeight: '900', color: Brand.greenText },
  saveSub: { fontSize: 12, color: Brand.muted, fontWeight: '600', marginTop: 2 },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minWidth: 120,
    height: 48,
    borderRadius: 14,
    backgroundColor: Brand.green,
    paddingHorizontal: 18,
  },
  saveBtnText: { color: Brand.white, fontSize: 15, fontWeight: '800' },

  // المنتقي
  picker: { zIndex: 50, backgroundColor: Brand.paper },
  pickerTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  pickerClose: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerTitlePill: {
    flex: 1,
    marginHorizontal: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 22,
    alignItems: 'center',
  },
  pickerTitleText: { color: '#FFF', fontSize: 15, fontWeight: '800' },
  pickerBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#FFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 16,
    gap: 10,
    elevation: 16,
  },
  pickerNote: { fontSize: 13.5, fontWeight: '800', color: Brand.greenText, lineHeight: 20 },
  pickerHint: { fontSize: 12.5, color: Brand.muted, lineHeight: 19 },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    borderRadius: 14,
    backgroundColor: Brand.green,
  },
  confirmBtnText: { color: Brand.white, fontSize: 15.5, fontWeight: '800' },

  // خطأ
  errorWrap: { flex: 1, alignItems: 'center', gap: 14, paddingHorizontal: 32, backgroundColor: '#F5F8F6' },
  errorText: { fontSize: 15, color: Brand.muted, fontWeight: '600', textAlign: 'center' },
  errorBtn: { backgroundColor: Brand.green, paddingHorizontal: 28, paddingVertical: 12, borderRadius: 14 },
  errorBtnText: { color: Brand.white, fontSize: 14.5, fontWeight: '800' },
});