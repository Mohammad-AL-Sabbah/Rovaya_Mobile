import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import React, { useState, useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';

import { Brand } from '@/constants/brand';
import { useAuth } from '@/auth/auth-context';
import { API_URL } from '@/api/config';
import { fetchProfile, uploadProfileImage } from '@/api/profile';
import { getVerificationStatus } from '@/api/business';
import { useAsync } from '@/hooks/use-async';

const resolveImageUrl = (url?: string | null) => {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  const origin = API_URL.replace(/\/api\/?$/i, '').replace(/\/$/, '');
  return `${origin}${url.startsWith('/') ? '' : '/'}${url}`;
};

// ✅ تحويل أرقام الـ Enum من الباك إند إلى نصوص
const STATUS_MAP: Record<number, string> = {
  0: 'NotVerified',
  1: 'Pending',
  2: 'Verified',
  3: 'Rejected',
};

const normalizeStatus = (raw: any): string => {
  if (typeof raw === 'number') return STATUS_MAP[raw] ?? 'NotVerified';
  if (typeof raw === 'string') return raw;
  return 'NotVerified';
};

export default function ProfileScreen() {
  const { t, i18n } = useTranslation();
  const { user, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const isArabic = i18n.language === 'ar';
  const tr = (ar: string, en: string) => (isArabic ? ar : en);

  const { data: profile, loading, reload } = useAsync(fetchProfile, 'profile');

  // ✅ حالة التوثيق
  const [verification, setVerification] = useState<any>(null);
  const [loadingVerification, setLoadingVerification] = useState(true);

  const fetchVerificationStatus = useCallback(async () => {
    setLoadingVerification(true);
    const status = await getVerificationStatus();
    if (status) {
      // تطبيع الـ status إلى نص
      setVerification({ ...status, status: normalizeStatus(status.status) });
    } else {
      // افتراضي: غير موثّق
      setVerification({ status: 'NotVerified', canAddPlaces: false, notes: null });
    }
    setLoadingVerification(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
      fetchVerificationStatus();
    }, [reload, fetchVerificationStatus])
  );

  const [uploading, setUploading] = useState(false);

  const fullName = `${profile?.firstName || ''} ${profile?.lastName || ''}`.trim();
  const userEmail = profile?.email || user?.email || '';
  const userCountry = profile?.country || '';
  const avatarUrl = resolveImageUrl(profile?.profileImageUrl);

  const isVerified = verification?.status === 'Verified';

  const handleLogout = () => {
    Alert.alert(
      t('settings.logoutConfirmTitle'),
      t('settings.logoutConfirmText'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('settings.logout'), style: 'destructive', onPress: () => signOut() },
      ]
    );
  };

  const uploadImage = async (uri: string) => {
    setUploading(true);
    try {
      const result = await uploadProfileImage(uri);
      if (result.success) {
        Alert.alert(tr('تم بنجاح', 'Success'), tr('تم تحديث صورتك الشخصية بنجاح', 'Profile picture updated'));
        reload();
      } else {
        Alert.alert(tr('تعذر التحديث', 'Error'), result.message || tr('فشل رفع الصورة', 'Upload failed'));
      }
    } catch (err: any) {
      Alert.alert(tr('حدث خطأ', 'Error'), err?.serverMessage || tr('حدث خطأ أثناء رفع الصورة', 'Upload error'));
    } finally {
      setUploading(false);
    }
  };

  const pickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(tr('إذن مطلوب', 'Permission Required'), tr('نحتاج إذن الوصول إلى الصور', 'Photo library permission required'));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (!result.canceled && result.assets[0]) {
      await uploadImage(result.assets[0].uri);
    }
  };

  const menuItems = [
    {
      title: tr('الملف الطبي', 'Medical Profile'),
      subtitle: tr('الأمراض والأدوية والحساسية', 'Diseases, medications and allergies'),
      icon: 'heart-outline' as const,
      tint: '#E74C3C',
      onPress: () => router.push('/profile/medical'),
    },
    {
      title: tr('أرقام الطوارئ', 'Emergency Contacts'),
      subtitle: tr('أرقام مهمة للحالات الطارئة', 'Important emergency contact numbers'),
      icon: 'call-outline' as const,
      tint: '#2E86DE',
      onPress: () => router.push('/profile/emergency'),
    },
  ];

  // ✅ القسم الديناميكي للأعمال التجارية
  const renderBusinessSection = () => {
    if (loadingVerification) {
      return (
        <View style={styles.section}>
          <View style={[styles.sectionHeader, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
            <View style={styles.sectionDot} />
            <Text style={styles.sectionTitle}>{tr('الأعمال التجارية', 'Business & Places')}</Text>
            <View style={styles.sectionLine} />
          </View>
          <View style={[styles.menuCard, { padding: 20, alignItems: 'center' }]}>
            <ActivityIndicator size="small" color={Brand.green} />
            <Text style={[styles.menuSubtitle, { marginTop: 8 }]}>{tr('جاري التحميل...', 'Loading...')}</Text>
          </View>
        </View>
      );
    }

    // ✅ الأنواع صريحة (string) لحل خطأ ts(2322)
    let icon: string = 'briefcase-outline';
    let tint: string = Brand.muted;
    let title: string = '';
    let subtitle: string = '';
    let actionText: string = '';
    let actionRoute: string | null = null; // ✅ تم تغيير النوع للسماح بـ null
    let bgColor: string = '#F8FAF9';
    let borderColor: string = '#E4EBE6';

    switch (verification?.status) {
      case 'Pending':
        title = tr('الطلب قيد المراجعة', 'Request under review');
        subtitle = tr('تم استلام طلبك وهو قيد المراجعة من قبل فريق الإدارة. سنبلغك فور الانتهاء.', 'Your request is being reviewed by our admin team. We will notify you soon.');
        actionText = ''; 
        actionRoute = null; // ✅ إلغاء المسار لمنع التوجيه لصفحة غير موجودة
        tint = '#D97706';
        bgColor = '#FFFBEB';
        borderColor = '#FDE68A';
        icon = 'time-outline';
        break;

      case 'Verified':
        title = tr('حساب موثّق كصاحب عمل', 'Verified Business Owner');
        subtitle = tr('يمكنك الآن إضافة وإدارة أماكنك التجارية على الخريطة.', 'You can now add and manage your business places on the map.');
        actionText = tr('إدارة الأماكن', 'Manage Places');
        actionRoute = '/profile/my-business-places';
        tint = '#059669';
        bgColor = '#ECFDF5';
        borderColor = '#6EE7B7';
        icon = 'shield-checkmark';
        break;

      case 'Rejected':
        title = tr('تم رفض طلب التوثيق', 'Verification Rejected');
        subtitle = verification?.notes || tr('يرجى مراجعة سبب الرفض وإعادة التقديم بمعلومات أدق.', 'Please review the rejection reason and re-apply with accurate information.');
        actionText = tr('إعادة تقديم الطلب', 'Re-apply');
        actionRoute = '/profile/verification-request';
        tint = '#DC2626';
        bgColor = '#FEF2F2';
        borderColor = '#FECACA';
        icon = 'alert-circle-outline';
        break;

      case 'NotVerified':
      default:
        title = tr('وثّق حسابك لإضافة مكانك', 'Verify to add your place');
        subtitle = tr('أضف مطعمك، متجرك، أو نشاطك التجاري على خريطة روفايا ليصل إليك آلاف الزوار.', 'Add your business to the Rovaya map and reach thousands of visitors.');
        actionText = tr('طلب التوثيق', 'Request Verification');
        actionRoute = '/profile/verification-request';
        tint = Brand.green;
        bgColor = '#F0FDF4';
        borderColor = '#BBF7D0';
        break;
    }

    return (
      <View style={styles.section}>
        <View style={[styles.sectionHeader, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          <View style={styles.sectionDot} />
          <Text style={styles.sectionTitle}>{tr('الأعمال التجارية', 'Business & Places')}</Text>
          <View style={styles.sectionLine} />
        </View>

        <Pressable
          onPress={() => actionRoute ? router.push(actionRoute as any) : null}
          disabled={!actionRoute} // ✅ تعطيل الضغط تماماً إذا لم يكن هناك مسار (حالة Pending)
          style={({ pressed }) => [
            styles.businessCard,
            {
              backgroundColor: bgColor,
              borderColor: borderColor,
              // إزالة تأثير الضغط إذا لم يكن هناك إجراء متاح
              opacity: actionRoute ? (pressed ? 0.85 : 1) : 1,
              transform: actionRoute ? [{ scale: pressed ? 0.98 : 1 }] : [{ scale: 1 }],
              flexDirection: isArabic ? 'row-reverse' : 'row',
            },
          ]}
        >
          <View style={[styles.businessIcon, { backgroundColor: `${tint}15` }]}>
            <Ionicons name={icon as any} size={28} color={tint} />
          </View>
          <View style={[styles.businessContent, { alignItems: isArabic ? 'flex-end' : 'flex-start' }]}>
            <Text style={[styles.businessTitle, { color: tint }]}>{title}</Text>
            <Text style={styles.businessSubtitle}>{subtitle}</Text>
            
            {/* ✅ عرض الزر فقط إذا كان هناك actionRoute معرف */}
            {actionRoute && (
              <View style={[styles.actionPill, { backgroundColor: tint }]}>
                <Text style={styles.actionPillText}>{actionText}</Text>
                <Ionicons name={isArabic ? 'arrow-back' : 'arrow-forward'} size={14} color="#FFF" />
              </View>
            )}
          </View>
        </Pressable>
      </View>
    );
  };

  const renderMenuSection = (title: string, items: typeof menuItems) => (
    <View style={styles.section}>
      <View style={[styles.sectionHeader, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
        <View style={styles.sectionDot} />
        <Text style={styles.sectionTitle}>{title}</Text>
        <View style={styles.sectionLine} />
      </View>
      <View style={styles.menuCard}>
        {items.map((item, index) => (
          <React.Fragment key={item.title}>
            <Pressable
              onPress={item.onPress}
              style={({ pressed }) => [
                styles.menuItem,
                {
                  flexDirection: isArabic ? 'row-reverse' : 'row',
                  opacity: pressed ? 0.75 : 1,
                  transform: [{ scale: pressed ? 0.985 : 1 }],
                },
              ]}
            >
              <View style={[styles.menuIcon, { backgroundColor: `${item.tint}1A` }]}>
                <Ionicons name={item.icon} size={23} color={item.tint} />
              </View>
              <View style={[styles.menuContent, { alignItems: isArabic ? 'flex-end' : 'flex-start' }]}>
                <Text style={styles.menuTitle}>{item.title}</Text>
                <Text style={styles.menuSubtitle}>{item.subtitle}</Text>
              </View>
              <View style={styles.chevronCircle}>
                <Ionicons name={isArabic ? 'chevron-back' : 'chevron-forward'} size={16} color={Brand.green} />
              </View>
            </Pressable>
            {index !== items.length - 1 && <View style={styles.menuDivider} />}
          </React.Fragment>
        ))}
      </View>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Brand.green} />
        <Text style={styles.loadingText}>{isArabic ? 'جاري تحميل بياناتك...' : 'Loading your profile...'}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 24 }}>
        {/* ---------- Header ---------- */}
        <LinearGradient colors={[Brand.deep, Brand.green]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.header}>
          <View style={[styles.headerContent, { paddingTop: insets.top + 18, flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
            <View style={[styles.headerText, { alignItems: isArabic ? 'flex-end' : 'flex-start' }]}>
              <View style={styles.greetingPill}>
                <Text style={styles.headerGreeting}>{isArabic ? 'مرحباً بعودتك 👋' : 'Welcome back 👋'}</Text>
              </View>
              <View style={{ flexDirection: isArabic ? 'row-reverse' : 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text style={styles.headerName} numberOfLines={1}>{fullName || (isArabic ? 'مسافر' : 'Traveler')}</Text>
                {/* ✅ شارة التوثيق */}
                {isVerified && (
                  <View style={styles.verifiedBadge}>
                    <Ionicons name="shield-checkmark" size={14} color="#FFF" />
                    <Text style={styles.verifiedBadgeText}>{isArabic ? 'موثّق' : 'Verified'}</Text>
                  </View>
                )}
              </View>
              <Text style={styles.headerSubtitle}>{isArabic ? 'اكتشف المزيد من رحلتك مع روفايا' : 'Make every journey memorable with ROVAYA'}</Text>
            </View>
          </View>
          <View style={styles.decorCircleOne} />
          <View style={styles.decorCircleTwo} />
          <View style={styles.decorCircleThree} />
        </LinearGradient>

        {/* ---------- Profile card ---------- */}
        <View style={styles.profileCard}>
          <View style={styles.avatarWrapper}>
            <LinearGradient
              colors={['#2ECC71', Brand.green]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.avatarRing}
            >
              <View style={styles.avatarInner}>
                {avatarUrl ? (
                  <Image source={{ uri: avatarUrl }} style={styles.avatar} contentFit="cover" transition={250} />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <Ionicons name="person" size={43} color={Brand.green} />
                  </View>
                )}
              </View>
            </LinearGradient>
            <Pressable onPress={pickImage} disabled={uploading} style={styles.cameraButton}>
              {uploading ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="camera" size={18} color="#FFFFFF" />}
            </Pressable>
          </View>

          <Text style={styles.profileName}>{fullName || (isArabic ? 'مسافر' : 'Traveler')}</Text>
          <Text style={styles.profileEmail}>{userEmail}</Text>
          {userCountry ? (
            <View style={[styles.countryBadge, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
              <Ionicons name="location" size={14} color={Brand.green} />
              <Text style={styles.countryText}>{userCountry}</Text>
            </View>
          ) : null}

          <View style={styles.cardDivider} />

          <Pressable
            onPress={() => router.push('/profile/edit')}
            style={({ pressed }) => [
              styles.editButton,
              { opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
            ]}
          >
            <Ionicons name="create-outline" size={18} color="#FFFFFF" />
            <Text style={styles.editButtonText}>{isArabic ? 'تعديل الملف الشخصي' : 'Edit Profile'}</Text>
          </Pressable>
        </View>

        {/* ---------- Safety tip ---------- */}
        <View style={[styles.safetyCard, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          <View style={styles.safetyIcon}>
            <Ionicons name="shield-checkmark" size={24} color="#FFFFFF" />
          </View>
          <View style={[styles.safetyTextWrap, { alignItems: isArabic ? 'flex-end' : 'flex-start' }]}>
            <Text style={styles.safetyTitle}>{isArabic ? 'سافر بأمان وراحة بال' : 'Travel with peace of mind'}</Text>
            <Text style={[styles.safetyText, { textAlign: isArabic ? 'right' : 'left' }]}>
              {isArabic
                ? 'أكمل ملفك الطبي وأضف أرقام الطوارئ لنكون بجانبك وقت الحاجة.'
                : 'Complete your medical profile and add emergency contacts so we can be there when you need us.'}
            </Text>
          </View>
        </View>

        {renderMenuSection(isArabic ? 'المعلومات الشخصية' : 'Personal Information', menuItems)}

        {/* ✅ القسم الديناميكي للأعمال التجارية */}
        {renderBusinessSection()}

        {/* ---------- Footer ---------- */}
        <View style={styles.footer}>
          <View style={styles.footerLogo}>
            <Ionicons name="compass-outline" size={20} color={Brand.green} />
            <Text style={styles.footerBrand}>ROVAYA</Text>
          </View>
          <Text style={styles.footerText}>{isArabic ? 'اكتشف فلسطين... رحلة وراء كل حكاية' : 'Discover Palestine... Every journey tells a story'}</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F8F6' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F5F8F6' },
  loadingText: { marginTop: 14, color: Brand.muted, fontSize: 14, fontWeight: '500' },

  /* Header */
  header: { paddingBottom: 80, borderBottomLeftRadius: 36, borderBottomRightRadius: 36, overflow: 'hidden', position: 'relative' },
  headerContent: { paddingHorizontal: 24, justifyContent: 'space-between', alignItems: 'flex-start', zIndex: 2 },
  headerText: { flex: 1 },
  greetingPill: { backgroundColor: 'rgba(255,255,255,0.15)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', marginBottom: 10 },
  headerGreeting: { fontSize: 12, color: '#FFFFFF', fontWeight: '700' },
  headerName: { color: '#FFFFFF', fontSize: 28, fontWeight: '900' },
  headerSubtitle: { color: 'rgba(255,255,255,0.78)', fontSize: 12, marginTop: 8 },
  decorCircleOne: { position: 'absolute', width: 190, height: 190, borderRadius: 95, backgroundColor: 'rgba(255,255,255,0.05)', right: -65, top: -70 },
  decorCircleTwo: { position: 'absolute', width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,255,255,0.045)', left: -40, bottom: -45 },
  decorCircleThree: { position: 'absolute', width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(46,204,113,0.18)', right: 60, bottom: 30 },

  /* ✅ شارة التوثيق */
  verifiedBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.25)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
  verifiedBadgeText: { color: '#FFF', fontSize: 11, fontWeight: '800' },

  /* Profile card */
  profileCard: { backgroundColor: '#FFFFFF', marginHorizontal: 20, marginTop: -56, borderRadius: 28, paddingHorizontal: 22, paddingTop: 22, paddingBottom: 22, alignItems: 'center', elevation: 6, shadowColor: '#173C2B', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.09, shadowRadius: 16, zIndex: 3 },
  avatarWrapper: { position: 'relative', marginBottom: 14 },
  avatarRing: { width: 118, height: 118, borderRadius: 59, padding: 4, alignItems: 'center', justifyContent: 'center' },
  avatarInner: { width: '100%', height: '100%', borderRadius: 55, borderWidth: 3, borderColor: '#FFFFFF', backgroundColor: '#EAF4EE', overflow: 'hidden' },
  avatar: { width: '100%', height: '100%' },
  avatarPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8F3EC' },
  cameraButton: { position: 'absolute', bottom: 2, right: 2, width: 38, height: 38, borderRadius: 19, backgroundColor: Brand.green, borderWidth: 3, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', elevation: 3 },
  profileName: { fontSize: 22, fontWeight: '900', color: Brand.greenText, marginTop: 2 },
  profileEmail: { fontSize: 13, color: '#89968F', marginTop: 5 },
  countryBadge: { alignItems: 'center', gap: 6, backgroundColor: '#EDF6F0', paddingHorizontal: 13, paddingVertical: 7, borderRadius: 20, marginTop: 14 },
  countryText: { fontSize: 12, fontWeight: '700', color: Brand.green },
  cardDivider: { alignSelf: 'stretch', height: 1, backgroundColor: '#EEF2EF', marginTop: 20 },
  editButton: { alignSelf: 'stretch', marginTop: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Brand.green, paddingVertical: 13, borderRadius: 15 },
  editButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },

  /* Safety card */
  safetyCard: { alignItems: 'center', gap: 14, marginHorizontal: 20, marginTop: 20, padding: 16, borderRadius: 22, backgroundColor: '#EAF6EF', borderWidth: 1, borderColor: '#D5ECDD' },
  safetyIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: Brand.green, alignItems: 'center', justifyContent: 'center' },
  safetyTextWrap: { flex: 1, gap: 4 },
  safetyTitle: { color: Brand.greenText, fontSize: 14, fontWeight: '900' },
  safetyText: { color: '#5C6F65', fontSize: 12, lineHeight: 19 },

  /* Menu */
  section: { marginTop: 26, marginHorizontal: 20 },
  sectionHeader: { alignItems: 'center', marginBottom: 13, gap: 10 },
  sectionDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#2ECC71' },
  sectionTitle: { color: Brand.greenText, fontSize: 15, fontWeight: '900' },
  sectionLine: { flex: 1, height: 1, backgroundColor: '#E4EBE6' },
  menuCard: { backgroundColor: '#FFFFFF', borderRadius: 22, paddingHorizontal: 15, borderWidth: 1, borderColor: '#EDF1EE', elevation: 2, shadowColor: '#173C2B', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8 },
  menuItem: { alignItems: 'center', paddingVertical: 16, gap: 12 },
  menuIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  menuContent: { flex: 1, gap: 4 },
  menuTitle: { color: Brand.greenText, fontSize: 14, fontWeight: '800' },
  menuSubtitle: { color: '#929E97', fontSize: 11, fontWeight: '500' },
  chevronCircle: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#EDF6F0', alignItems: 'center', justifyContent: 'center' },
  menuDivider: { height: 1, backgroundColor: '#F0F3F1', marginHorizontal: 5 },

  /* ✅ Business Card */
  businessCard: { borderRadius: 22, padding: 18, borderWidth: 1, gap: 14, elevation: 2, shadowColor: '#173C2B', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8 },
  businessIcon: { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  businessContent: { flex: 1, gap: 6 },
  businessTitle: { fontSize: 15, fontWeight: '900' },
  businessSubtitle: { color: '#5C6F65', fontSize: 12, lineHeight: 18 },
  actionPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, marginTop: 4, alignSelf: 'flex-start' },
  actionPillText: { color: '#FFF', fontSize: 12, fontWeight: '800' },

  /* Footer */
  footer: { alignItems: 'center', marginTop: 36, paddingHorizontal: 25 },
  footerLogo: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  footerBrand: { color: Brand.green, fontSize: 14, fontWeight: '900', letterSpacing: 2 },
  footerText: { color: '#A0AAA4', fontSize: 11, marginTop: 9, textAlign: 'center' },
});