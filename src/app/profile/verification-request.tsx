import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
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
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Brand } from '@/constants/brand';
import { submitVerificationRequest } from '@/api/business';

export default function VerificationRequestScreen() {
  const { i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const isArabic = i18n.language === 'ar';
  const tr = (ar: string, en: string) => (isArabic ? ar : en);

  const [formData, setFormData] = useState({
    requestTitle: '',
    businessName: '',
    businessAddress: '',
    contactPhone: '',
    contactEmail: '',
    description: '',
  });

  const [loading, setLoading] = useState(false);

  const updateField = (key: string, value: string) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async () => {
    // ✅ التحقق من الحقول الإلزامية
    if (!formData.requestTitle.trim()) {
      Alert.alert(tr('تنبيه', 'Alert'), tr('يرجى إدخال عنوان للطلب', 'Please enter a request title'));
      return;
    }
    if (!formData.contactPhone.trim()) {
      Alert.alert(tr('تنبيه', 'Alert'), tr('يرجى إدخال رقم هاتف للتواصل', 'Please enter a contact phone number'));
      return;
    }
    if (!formData.description.trim()) {
      Alert.alert(tr('تنبيه', 'Alert'), tr('يرجى كتابة وصف للنشاط', 'Please write a description of your business'));
      return;
    }

    setLoading(true);
    try {
      const response = await submitVerificationRequest({
        requestTitle: formData.requestTitle.trim(),
        description: formData.description.trim(),
        contactPhone: formData.contactPhone.trim(),
        contactEmail: formData.contactEmail.trim() || undefined,
        businessName: formData.businessName.trim() || undefined,
        businessAddress: formData.businessAddress.trim() || undefined,
      });

      if (response.success) {
        Alert.alert(
          tr('تم بنجاح', 'Success'),
          tr('تم إرسال طلب التوثيق بنجاح. سيتم مراجعته من قبل الإدارة وإشعارك بالنتيجة.', 'Verification request submitted successfully. It will be reviewed by the admin and you will be notified.'),
          [
            {
              text: tr('حسناً', 'OK'),
              onPress: () => router.back(), // العودة للبروفايل لتحديث الحالة
            },
          ]
        );
      } else {
        Alert.alert(tr('فشل', 'Failed'), response.message || tr('تعذر إرسال الطلب', 'Could not submit request'));
      }
    } catch (error: any) {
      Alert.alert(tr('خطأ', 'Error'), error.message || tr('حدث خطأ في الشبكة', 'Network error occurred'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      {/* الرأس */}
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name={isArabic ? 'arrow-forward' : 'arrow-back'} size={24} color={Brand.green} />
        </Pressable>
        <Text style={styles.headerTitle}>{tr('طلب توثيق حساب', 'Verification Request')}</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView 
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }} 
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* بطاقة توضيحية */}
        <View style={styles.infoCard}>
          <Ionicons name="information-circle" size={24} color={Brand.green} />
          <Text style={styles.infoText}>
            {tr(
              'يرجى تعبئة البيانات أدناه بدقة. ستقوم الإدارة بمراجعة طلبك والتواصل معك عبر رقم الهاتف أو البريد الإلكتروني.',
              'Please fill in the data below accurately. The administration will review your request and contact you via phone or email.'
            )}
          </Text>
        </View>

        {/* الحقول */}
        <View style={styles.form}>
          <Text style={styles.label}>{tr('عنوان الطلب', 'Request Title')} *</Text>
          <TextInput
            style={styles.input}
            value={formData.requestTitle}
            onChangeText={(v) => updateField('requestTitle', v)}
            placeholder={tr('مثال: توثيق مطعم الواحة', 'e.g., Verify Al-Waha Restaurant')}
          />

          <Text style={styles.label}>{tr('اسم النشاط التجاري', 'Business Name')}</Text>
          <TextInput
            style={styles.input}
            value={formData.businessName}
            onChangeText={(v) => updateField('businessName', v)}
            placeholder={tr('اسم المحل أو الشركة', 'Store or company name')}
          />

          <Text style={styles.label}>{tr('عنوان النشاط', 'Business Address')}</Text>
          <TextInput
            style={styles.input}
            value={formData.businessAddress}
            onChangeText={(v) => updateField('businessAddress', v)}
            placeholder={tr('المدينة، الشارع، معلم قريب', 'City, street, nearby landmark')}
          />

          <Text style={styles.label}>{tr('رقم هاتف التواصل', 'Contact Phone')} *</Text>
          <TextInput
            style={styles.input}
            value={formData.contactPhone}
            onChangeText={(v) => updateField('contactPhone', v)}
            placeholder="0599xxxxxx"
            keyboardType="phone-pad"
            maxLength={15}
          />

          <Text style={styles.label}>{tr('البريد الإلكتروني (اختياري)', 'Email (Optional)')}</Text>
          <TextInput
            style={styles.input}
            value={formData.contactEmail}
            onChangeText={(v) => updateField('contactEmail', v)}
            placeholder="example@email.com"
            keyboardType="email-address"
            autoCapitalize="none"
          />

          <Text style={styles.label}>{tr('وصف النشاط والطلب', 'Business Description')} *</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            value={formData.description}
            onChangeText={(v) => updateField('description', v)}
            placeholder={tr('اشرح باختصار طبيعة عملك ولماذا تريد إضافته للخريطة...', 'Briefly explain your business and why you want to add it to the map...')}
            multiline
            numberOfLines={5}
            textAlignVertical="top"
          />

          {/* زر الإرسال */}
          <Pressable
            onPress={handleSubmit}
            disabled={loading}
            style={({ pressed }) => [
              styles.submitButton,
              { opacity: pressed || loading ? 0.7 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
            ]}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <>
                <Ionicons name="send" size={20} color="#FFF" />
                <Text style={styles.submitButtonText}>{tr('إرسال طلب التوثيق', 'Submit Verification Request')}</Text>
              </>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F8F6' },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    paddingHorizontal: 20, 
    paddingBottom: 16, 
    backgroundColor: '#FFF', 
    borderBottomWidth: 1, 
    borderBottomColor: Brand.line 
  },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '900', color: Brand.greenText },

  infoCard: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 16,
    padding: 16,
    marginBottom: 24,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    color: '#166534',
    lineHeight: 20,
  },

  form: { gap: 16 },
  label: { fontSize: 14, fontWeight: '700', color: Brand.greenText, marginBottom: 4 },
  input: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: Brand.line,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    color: Brand.greenText,
  },
  textArea: { height: 120 },

  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: Brand.green,
    paddingVertical: 16,
    borderRadius: 14,
    marginTop: 12,
    shadowColor: Brand.green,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  submitButtonText: { color: '#FFF', fontSize: 16, fontWeight: '800' },
});