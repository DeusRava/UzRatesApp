import {useRates, NoRates} from '../RatesContext';
import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  RefreshControl, StatusBar, TextInput,
} from 'react-native';
import { Rate, flag, MAIN_CURRENCIES, formatNumber } from '../utils/api';
import { COLORS, SPACING, RADIUS } from '../utils/theme';

function RateCard({ item, onPress }: { item: Rate; onPress: (r: Rate) => void }) {
  const isUp = item.diff > 0;
  const isDown = item.diff < 0;
  const diffColor = isUp ? COLORS.green : isDown ? COLORS.red : COLORS.textMuted;
  const diffSign = isUp ? '+' : '';
  const nominal = item.nominal > 1 ? `${item.nominal} ` : '';

  return (
    <TouchableOpacity style={styles.card} onPress={() => onPress(item)} activeOpacity={0.7}>
      <View style={styles.cardLeft}>
        <Text style={styles.cardFlag} allowFontScaling={false}>{flag(item.code)}</Text>
        <View>
          <Text style={styles.cardCode}>{nominal}{item.code}</Text>
          <Text style={styles.cardName} numberOfLines={1}>{item.nameRu}</Text>
        </View>
      </View>
      <View style={styles.cardRight}>
        <Text style={styles.cardRate}>{formatNumber(item.rate)}</Text>
        <Text style={[styles.cardDiff, { color: diffColor }]}>
          {isUp ? '▲' : isDown ? '▼' : '—'} {diffSign}{formatNumber(item.diff)}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

function DetailModal({ rate, onClose }: { rate: Rate; onClose: () => void }) {
  const isUp = rate.diff > 0;
  const isDown = rate.diff < 0;
  const diffColor = isUp ? COLORS.green : isDown ? COLORS.red : COLORS.textMuted;

  return (
    <View style={styles.modalOverlay}>
      <TouchableOpacity style={styles.modalBackdrop} onPress={onClose} />
      <View style={styles.modalCard}>
        <Text style={styles.modalFlag} allowFontScaling={false}>{flag(rate.code)}</Text>
        <Text style={styles.modalCode}>{rate.code}</Text>
        <Text style={styles.modalName}>{rate.nameRu}</Text>
        <View style={styles.modalDivider} />
        <View style={styles.modalRow}>
          <Text style={styles.modalLabel}>Курс</Text>
          <Text style={styles.modalValue}>{formatNumber(rate.rate)} сум</Text>
        </View>
        {rate.nominal > 1 && (
          <View style={styles.modalRow}>
            <Text style={styles.modalLabel}>Номинал</Text>
            <Text style={styles.modalValue}>{rate.nominal}</Text>
          </View>
        )}
        <View style={styles.modalRow}>
          <Text style={styles.modalLabel}>Изменение</Text>
          <Text style={[styles.modalValue, { color: diffColor }]}>
            {isUp ? '+' : ''}{formatNumber(rate.diff)} сум
          </Text>
        </View>
        <View style={styles.modalRow}>
          <Text style={styles.modalLabel}>Дата</Text>
          <Text style={styles.modalValue}>{rate.date}</Text>
        </View>
        <TouchableOpacity style={styles.modalClose} onPress={onClose}>
          <Text style={styles.modalCloseText}>Закрыть</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function RatesScreen() {
  const {rates, refreshing, refresh, cached, message} = useRates();
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [code, setCode] = useState('');
  const selected = rates.find(r => r.code === code);
  const q = search.trim().toUpperCase();
  const filtered = rates.filter(r => q
    ? r.code.includes(q) || r.nameRu.toUpperCase().includes(q)
    : showAll || MAIN_CURRENCIES.includes(r.code));

  if (!rates.length) return <NoRates/>;
  const date = rates[0]?.date || '';

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.bg} />

      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>🇺🇿 Курсы валют</Text>
          <Text style={styles.headerSub}>ЦБ Узбекистана · {date}</Text>
        </View>
        <View style={styles.cacheBadge}>
          <Text style={styles.cacheText}>{cached ? 'Из кэша' : 'Из сети'}</Text>
        </View>
      </View>

      {message ? <Text style={styles.errorBanner}>{message}</Text> : null}

      {/* Search */}
      <View style={styles.searchBox}>
        <Text style={styles.searchIcon}>🔍</Text>
        <TextInput
          style={styles.searchInput}
          placeholder="Поиск валюты..."
          placeholderTextColor={COLORS.textMuted}
          value={search}
          onChangeText={setSearch}
          autoCapitalize="characters"
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch('')}>
            <Text style={styles.clearBtn}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Toggle */}
      {!search && (
        <View style={styles.toggleRow}>
          <TouchableOpacity
            style={[styles.toggleBtn, !showAll && styles.toggleActive]}
            onPress={() => setShowAll(false)}
          >
            <Text style={[styles.toggleText, !showAll && styles.toggleTextActive]}>Основные</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleBtn, showAll && styles.toggleActive]}
            onPress={() => setShowAll(true)}
          >
            <Text style={[styles.toggleText, showAll && styles.toggleTextActive]}>Все ({rates.length})</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Subtitle */}
      <Text style={styles.subtitle}>Сумов за указанный номинал</Text>

      <FlatList
        data={filtered}
        ListEmptyComponent={<Text style={styles.subtitle}>Валюты не найдены</Text>}
        keyExtractor={item => item.code}
        renderItem={({ item }) => <RateCard item={item} onPress={r => setCode(r.code)} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={COLORS.accent} />}
        contentContainerStyle={{ paddingBottom: 100 }}
        showsVerticalScrollIndicator={false}
      />

      {selected && <DetailModal rate={selected} onClose={() => setCode('')} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },

  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end',
    paddingHorizontal: SPACING.md, paddingTop: SPACING.xl, paddingBottom: SPACING.md,
  },
  headerTitle: { color: COLORS.text, fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  headerSub: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  cacheBadge: {
    backgroundColor: COLORS.accentSoft, borderRadius: RADIUS.full,
    paddingHorizontal: 10, paddingVertical: 4,
  },
  cacheText: { color: COLORS.accent, fontSize: 11, fontWeight: '600' },

  errorBanner: {
    backgroundColor: COLORS.redSoft, color: COLORS.red,
    paddingHorizontal: SPACING.md, paddingVertical: 8, fontSize: 13,
  },

  searchBox: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: COLORS.bgCard, marginHorizontal: SPACING.md,
    borderRadius: RADIUS.md, paddingHorizontal: SPACING.sm,
    marginBottom: SPACING.sm, borderWidth: 1, borderColor: COLORS.border,
  },
  searchIcon: { fontSize: 16, marginRight: 6 },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 15, paddingVertical: 10 },
  clearBtn: { color: COLORS.textMuted, fontSize: 16, padding: 4 },

  toggleRow: {
    flexDirection: 'row', marginHorizontal: SPACING.md,
    backgroundColor: COLORS.bgCard, borderRadius: RADIUS.md,
    padding: 3, marginBottom: SPACING.sm, borderWidth: 1, borderColor: COLORS.border,
  },
  toggleBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: RADIUS.sm - 2 },
  toggleActive: { backgroundColor: COLORS.accent },
  toggleText: { color: COLORS.textMuted, fontSize: 13, fontWeight: '600' },
  toggleTextActive: { color: COLORS.white },

  subtitle: {
    color: COLORS.textMuted, fontSize: 11, marginHorizontal: SPACING.md,
    marginBottom: 6, letterSpacing: 0.5, textTransform: 'uppercase',
  },

  card: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: COLORS.bgCard, marginHorizontal: SPACING.md,
    marginBottom: 8, borderRadius: RADIUS.md, padding: SPACING.md,
    borderWidth: 1, borderColor: COLORS.border,
  },
  cardLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  cardFlag: { color: COLORS.textSecondary, width: 36, fontSize: 18, textAlign: 'center', marginRight: 12, borderRadius: 4 },
  cardCode: { color: COLORS.text, fontWeight: '700', fontSize: 16 },
  cardName: { color: COLORS.textMuted, fontSize: 12, marginTop: 1, maxWidth: 160 },
  cardRight: { alignItems: 'flex-end' },
  cardRate: { color: COLORS.text, fontSize: 16, fontWeight: '700', letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  cardDiff: { fontSize: 12, fontWeight: '600', marginTop: 2 },

  modalOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', zIndex: 100 },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.7)' },
  modalCard: {
    backgroundColor: COLORS.bgCardAlt, borderTopLeftRadius: 24,
    borderTopRightRadius: 24, padding: SPACING.xl, alignItems: 'center',
    borderWidth: 1, borderColor: COLORS.borderLight,
  },
  modalFlag: { color: COLORS.textSecondary, width: 72, fontSize: 36, textAlign: 'center', marginBottom: 12, borderRadius: 8 },
  modalCode: { color: COLORS.text, fontSize: 28, fontWeight: '800' },
  modalName: { color: COLORS.textSecondary, fontSize: 14, marginTop: 4, marginBottom: 16 },
  modalDivider: { width: '100%', height: 1, backgroundColor: COLORS.border, marginBottom: 16 },
  modalRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    width: '100%', paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  modalLabel: { color: COLORS.textMuted, fontSize: 15 },
  modalValue: { color: COLORS.text, fontSize: 15, fontWeight: '600' },
  modalClose: {
    marginTop: 20, backgroundColor: COLORS.accent, borderRadius: RADIUS.md,
    paddingHorizontal: 48, paddingVertical: 14,
  },
  modalCloseText: { color: COLORS.white, fontWeight: '700', fontSize: 16 },
});
