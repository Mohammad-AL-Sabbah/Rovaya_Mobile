import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { Brand } from '@/constants/brand';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function parsePlan(json?: string): any | null {
  try {
    return json ? JSON.parse(json) : null;
  } catch {
    return null;
  }
}

type Props = {
  visible: boolean;
  trip: any | null;
  onClose: () => void;
  onEdit: (trip: any) => void;
  onViewMap: (trip: any) => void;
  onActivate?: (trip: any) => void;
  activating?: boolean;
};

export default function TripDetailsModal({
  visible,
  trip,
  onClose,
  onEdit,
  onViewMap,
  onActivate,
  activating,
}: Props) {
  const { i18n } = useTranslation();
  const { height } = useWindowDimensions();
  const isArabic = !!i18n.language?.startsWith('ar');
  const tr = (ar: string, en: string) => (isArabic ? ar : en);
  const pick = (ar?: string, en?: string) => (isArabic ? ar || en || '' : en || ar || '');

  const plan = useMemo(() => parsePlan(trip?.itineraryJson), [trip?.itineraryJson]);
  const days: any[] = plan?.days ?? [];

  const typeIcon = (type: string): IconName =>
    type === 'food' || type === 'meal' ? 'restaurant-outline' : type === 'visit' ? 'eye-outline' : 'star-outline';

  const typeLabel = (type: string) =>
    type === 'food' || type === 'meal' ? tr('طعام', 'Food') : type === 'visit' ? tr('زيارة', 'Visit') : tr('نشاط', 'Activity');

  if (!trip) return null;

  const title = (plan ? pick(plan.trip_title, plan.trip_title_en) : '') || trip.tripTitle || '';
  const summary = plan ? pick(plan.summary, plan.summary_en) : '';
  const total = plan?.total_estimated_cost ?? trip.totalBudget;
  const people = Number(plan?.number_of_people) || 0;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* الحاوية: لا تلتقط أي أحداث، مجرد تنسيق */}
      <View style={styles.container}>
        {/* ✅ طبقة الخلفية المنفصلة: الضغط عليها فقط يغلق المودال */}
        <Pressable style={styles.backdrop} onPress={onClose} />

        {/* ✅ الكرت: View عادي فوق الخلفية، الـ ScrollView داخله يعمل بحرية */}
        <View style={[styles.card, { maxHeight: height * 0.86 }]}>
          {/* الرأس */}
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={3}>
                {title}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={Brand.muted} />
            </Pressable>
          </View>

          {/* المحتوى القابل للتمرير */}
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 16 }}
            keyboardShouldPersistTaps="handled"
          >
            {/* إحصائيات */}
            <View style={styles.statsRow}>
              <View style={styles.stat}>
                <Ionicons name="calendar-outline" size={16} color={Brand.green} />
                <Text style={styles.statText}>
                  {days.length} {tr('أيام', 'Days')}
                </Text>
              </View>
              {people > 0 && (
                <View style={styles.stat}>
                  <Ionicons name="people-outline" size={16} color={Brand.green} />
                  <Text style={styles.statText}>{people}</Text>
                </View>
              )}
              <View style={styles.stat}>
                <Ionicons name="cash-outline" size={16} color={Brand.green} />
                <Text style={styles.statText}>~${total}</Text>
              </View>
              {!!trip.startDate && (
                <View style={styles.stat}>
                  <Ionicons name="time-outline" size={16} color={Brand.green} />
                  <Text style={styles.statText}>{trip.startDate}</Text>
                </View>
              )}
            </View>

            {!!summary && <Text style={styles.summary}>{summary}</Text>}

            {!plan && (
              <Text style={styles.empty}>
                {tr('تعذّر قراءة تفاصيل الرحلة.', "Couldn't read the trip details.")}
              </Text>
            )}

            {/* الأيام */}
            {days.map((day: any, dayIndex: number) => (
              <View key={dayIndex} style={styles.dayBlock}>
                <View style={styles.dayHeader}>
                  <View style={styles.dayBadge}>
                    <Text style={styles.dayBadgeText}>{day.day_number}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.dayTitle} numberOfLines={2}>
                      {pick(day.theme, day.theme_en)}
                    </Text>
                    <Text style={styles.daySub}>
                      {pick(day.city, day.city_en)}
                      {day.date ? ` • ${day.date}` : ''}
                    </Text>
                  </View>
                  <View style={styles.dayCost}>
                    <Text style={styles.dayCostText}>${day.daily_cost}</Text>
                  </View>
                </View>

                {(day.activities ?? []).map((a: any, i: number) => {
                  const tips = pick(a.tips, a.tips_en);
                  const desc = pick(a.description, a.description_en);
                  return (
                    <View key={i} style={styles.activity}>
                      <View style={styles.timeCol}>
                        <Text style={styles.time}>{a.time}</Text>
                        <Text style={styles.timeEnd}>{a.end_time}</Text>
                      </View>
                      <View style={styles.divider} />
                      <View style={{ flex: 1 }}>
                        <View style={styles.typeBadge}>
                          <Ionicons name={typeIcon(a.activity_type)} size={12} color={Brand.green} />
                          <Text style={styles.typeText}>{typeLabel(a.activity_type)}</Text>
                          {a.is_custom && (
                            <Text style={styles.customTag}>• {tr('أضفته أنت', 'Added by you')}</Text>
                          )}
                        </View>
                        <Text style={styles.placeName}>{pick(a.place_name, a.place_name_en)}</Text>
                        {!!desc && <Text style={styles.desc}>{desc}</Text>}
                        <Text style={styles.cost}>
                          ${a.cost_per_person} / {tr('شخص', 'person')}
                        </Text>
                        {!!tips && (
                          <View style={styles.tips}>
                            <Ionicons name="bulb-outline" size={14} color={Brand.gold} />
                            <Text style={styles.tipsText}>{tips}</Text>
                          </View>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            ))}
          </ScrollView>

          {/* الأزرار الثابتة في الأسفل */}
          <View style={styles.footer}>
            {onActivate && (
              <Pressable
                onPress={() => onActivate(trip)}
                disabled={activating}
                style={[styles.btn, styles.activateBtn, activating && { opacity: 0.6 }]}
              >
                {activating ? (
                  <ActivityIndicator size="small" color={Brand.white} />
                ) : (
                  <>
                    <Ionicons name="star-outline" size={18} color={Brand.white} />
                    <Text style={styles.btnTextLight}>{tr('تفعيل الرحلة', 'Activate trip')}</Text>
                  </>
                )}
              </Pressable>
            )}

            <View style={styles.footerRow}>
              <Pressable onPress={() => onEdit(trip)} style={[styles.btn, styles.editBtn]}>
                <Ionicons name="create-outline" size={18} color={Brand.green} />
                <Text style={styles.btnTextGreen}>{tr('تعديل الرحلة', 'Edit trip')}</Text>
              </Pressable>
              <Pressable onPress={() => onViewMap(trip)} style={[styles.btn, styles.mapBtn]}>
                <Ionicons name="map-outline" size={18} color={Brand.white} />
                <Text style={styles.btnTextLight}>{tr('الخريطة', 'Map')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // ✅ الحاوية: تغطي الشاشة ولا تلتقط أحداث اللمسة
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  // ✅ الخلفية: طبقة منفصلة للإغلاق فقط
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  // ✅ الكرت: فوق الخلفية، View عادي يسمح للـ ScrollView بالعمل
  card: {
    width: '100%',
    backgroundColor: Brand.white,
    borderRadius: 24,
    padding: 18,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 12,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  title: { fontSize: 19, fontWeight: '900', color: Brand.greenText, lineHeight: 26 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F4F8F5',
    alignItems: 'center',
    justifyContent: 'center',
  },

  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  stat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Brand.mint,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  statText: { fontSize: 13, fontWeight: '800', color: Brand.green },
  summary: { fontSize: 14, color: Brand.body, lineHeight: 22, marginBottom: 12 },
  empty: { fontSize: 13, color: Brand.muted, textAlign: 'center', paddingVertical: 20 },

  dayBlock: {
    backgroundColor: '#F9FBFA',
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E8EDE9',
  },
  dayHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  dayBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Brand.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayBadgeText: { color: Brand.white, fontSize: 16, fontWeight: '900' },
  dayTitle: { fontSize: 14.5, fontWeight: '800', color: Brand.greenText },
  daySub: { fontSize: 12, color: Brand.muted, fontWeight: '600', marginTop: 2 },
  dayCost: { backgroundColor: Brand.gold, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  dayCostText: { color: Brand.white, fontSize: 12, fontWeight: '800' },

  activity: {
    flexDirection: 'row',
    backgroundColor: Brand.white,
    borderRadius: 12,
    padding: 10,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#EEF2EF',
  },
  timeCol: { width: 48, alignItems: 'center', justifyContent: 'center', gap: 3 },
  time: { fontSize: 13, fontWeight: '800', color: Brand.green },
  timeEnd: { fontSize: 10.5, color: Brand.muted },
  divider: { width: 2, backgroundColor: Brand.line, marginHorizontal: 8 },
  typeBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 },
  typeText: { fontSize: 11, fontWeight: '700', color: Brand.green },
  customTag: { fontSize: 11, fontWeight: '800', color: Brand.gold },
  placeName: { fontSize: 14.5, fontWeight: '800', color: Brand.greenText },
  desc: { fontSize: 12.5, color: Brand.body, lineHeight: 19, marginTop: 4 },
  cost: { fontSize: 12.5, fontWeight: '700', color: Brand.gold, marginTop: 6 },
  tips: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: '#FFF8E7',
    padding: 8,
    borderRadius: 8,
    marginTop: 6,
  },
  tipsText: { flex: 1, fontSize: 11.5, color: '#8B6914', lineHeight: 17, fontStyle: 'italic' },

  footer: { gap: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: Brand.line },
  footerRow: { flexDirection: 'row', gap: 10 },
  btn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 14,
  },
  editBtn: { backgroundColor: Brand.mint, borderWidth: 1, borderColor: Brand.green },
  mapBtn: { backgroundColor: Brand.green },
  activateBtn: { backgroundColor: Brand.gold },
  btnTextGreen: { color: Brand.green, fontSize: 14.5, fontWeight: '800' },
  btnTextLight: { color: Brand.white, fontSize: 14.5, fontWeight: '800' },
});