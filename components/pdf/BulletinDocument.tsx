import React from 'react'
import { Document, Page, Text, View, Image, StyleSheet, Svg, Path, Font } from '@react-pdf/renderer'
import { isObservationPositive, sumPrimaryBulletinCoefs, type PrimaryBulletinExtras } from '@/lib/primary-bulletin-template'

// Désactiver la césure automatique des mots (ex: empêcher "Mathéma-tiques" sur 2 lignes)
Font.registerHyphenationCallback((word) => [word])

const ROYAL_BLUE = '#1D4ED8'
const CRIMSON_RED = '#DC2626'
const FOREST_GREEN = '#15803D'
const DARK_INK = '#0F172A'
const PURE_BLACK = '#000000'
const GRID_BORDER = '#475569'
const SOFT_BG = '#F1F6FD'
const SOFT_HEADER_BG = '#E7EFFB'

/**
 * Trace une ligne de vrais petits points ronds réguliers et fins en vectoriel SVG,
 * évitant les traits épais ou tirets cassés (`_ _ _`) du style `dotted` natif de PDFKit.
 */
function DottedRule({
  width = 240,
  color = '#64748B',
  dotSize = 0.85,
  step = 3.1,
}: {
  width?: number
  color?: string
  dotSize?: number
  step?: number
}) {
  const parts: string[] = []
  for (let x = 1; x <= width - 1; x += step) {
    const x1 = x.toFixed(2)
    const x2 = (x + 0.45).toFixed(2)
    parts.push(`M ${x1} 1.1 L ${x2} 1.1`)
  }
  return (
    <Svg width={width} height={2.2} viewBox={`0 0 ${width} 2.2`}>
      <Path d={parts.join(' ')} stroke={color} strokeWidth={dotSize} strokeLinecap="round" fill="none" />
    </Svg>
  )
}

function DottedValueField({
  value,
  textStyle,
  ruleWidth = 260,
  ruleColor = '#64748B',
  center = false,
  minWidth,
}: {
  value: string
  textStyle?: any
  ruleWidth?: number
  ruleColor?: string
  center?: boolean
  minWidth?: number
}) {
  return (
    <View
      style={[
        {
          flex: minWidth ? undefined : 1,
          minWidth,
          overflow: 'hidden',
          flexDirection: 'column',
          justifyContent: 'flex-end',
        },
        center ? { alignItems: 'center' } : {},
      ]}
    >
      <Text
        style={[
          {
            minHeight: 12,
            paddingBottom: 0.5,
            maxLines: 1,
          },
          center ? { textAlign: 'center' } : {},
          textStyle,
        ]}
      >
        {value || ' '}
      </Text>
      <View style={{ width: '100%', overflow: 'hidden', alignItems: center ? 'center' : 'flex-start' }}>
        <DottedRule width={ruleWidth} color={ruleColor} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  // Page A4
  page: { padding: 20, fontFamily: 'Helvetica', fontSize: 9.5, color: DARK_INK, backgroundColor: '#FFFFFF' },

  // Secondaire styles (conservés personnalisables & identiques)
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, borderBottomWidth: 1.5, borderBottomColor: '#000', paddingBottom: 8 },
  headerCol: { flexDirection: 'column', alignItems: 'center', width: '32%' },
  headerLeft: { flexDirection: 'column', alignItems: 'flex-start', width: '34%' },
  headerRight: { flexDirection: 'column', alignItems: 'flex-end', width: '34%' },
  titleText: { fontSize: 10.5, fontFamily: 'Helvetica-Bold' },
  yearText: { fontSize: 9.5, fontFamily: 'Helvetica-Bold' },
  subtitleText: { fontSize: 8.5, fontFamily: 'Helvetica-Oblique' },
  schoolName: { fontSize: 14, fontFamily: 'Helvetica-Bold', textTransform: 'uppercase', textAlign: 'center' },
  bulletinTitle: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', marginTop: 3, textAlign: 'center' },

  studentInfo: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10, paddingVertical: 7, paddingHorizontal: 10, backgroundColor: '#f9fafb', borderRadius: 4, borderWidth: 1, borderColor: '#d1d5db' },
  infoCol: { flexDirection: 'column', width: '48%' },
  infoColCenter: { flexDirection: 'column', alignItems: 'center', width: '26%' },
  infoColRight: { flexDirection: 'column', alignItems: 'flex-end', width: '26%' },
  infoLabel: { fontSize: 7.5, color: '#4b5563' },
  infoValue: { fontSize: 11, fontFamily: 'Helvetica-Bold' },

  table: { width: '100%', borderWidth: 1, borderColor: '#000', marginBottom: 10 },
  rowHeader: { flexDirection: 'row', backgroundColor: '#e5e7eb', borderBottomWidth: 1, borderBottomColor: '#000', fontFamily: 'Helvetica-Bold', fontSize: 8.5 },
  row: { flexDirection: 'row', borderBottomWidth: 0.75, borderBottomColor: '#000', fontSize: 8.2 },
  colSubj: { width: '22%', padding: 3, borderRightWidth: 1, borderRightColor: '#000' },
  colScore: { width: '8%', padding: 3, textAlign: 'center', borderRightWidth: 1, borderRightColor: '#000' },
  colMoy: { width: '10%', padding: 3, textAlign: 'center', backgroundColor: '#e5e7eb', fontFamily: 'Helvetica-Bold', borderRightWidth: 1, borderRightColor: '#000' },
  colCoef: { width: '6%', padding: 3, textAlign: 'center', borderRightWidth: 1, borderRightColor: '#000' },
  colProd: { width: '10%', padding: 3, textAlign: 'center', backgroundColor: '#e5e7eb', fontFamily: 'Helvetica-Bold', borderRightWidth: 1, borderRightColor: '#000' },
  colProf: { width: '18%', padding: 3, borderRightWidth: 1, borderRightColor: '#000', fontSize: 7.5 },
  colAppr: { width: '26%', padding: 3, fontSize: 7.5, fontFamily: 'Helvetica-Oblique' },
  rowTotal: { flexDirection: 'row', backgroundColor: '#f3f4f6', borderBottomWidth: 1, borderBottomColor: '#000', fontFamily: 'Helvetica-Bold', fontSize: 8.5 },
  colTotalLabelSec: { width: '38%', padding: 3, textAlign: 'right', borderRightWidth: 1, borderRightColor: '#000' },

  statsBox: { flexDirection: 'row', justifyContent: 'center', gap: 20, marginBottom: 15 },
  statItem: { padding: 10, backgroundColor: '#f9fafb', borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 8, alignItems: 'center', width: '45%' },
  statLabel: { fontSize: 9, color: '#4b5563', fontFamily: 'Helvetica-Bold', marginBottom: 4 },
  statValue: { fontSize: 24, fontFamily: 'Helvetica-Bold' },
  statSub: { fontSize: 12, color: '#6b7280', fontFamily: 'Helvetica' },
  statsGrid: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 15 },
  gridItem: { flex: 1, marginHorizontal: 4, padding: 8, backgroundColor: '#f9fafb', borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 8, alignItems: 'center' },
  signaturesRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 15, paddingHorizontal: 10 },
  signBlock: { width: '30%', alignItems: 'center' },
  signTitle: { fontFamily: 'Helvetica-Bold', textDecoration: 'underline', marginBottom: 30, fontSize: 10 },
  signText: { fontSize: 9, textAlign: 'center', marginTop: 10 },
  signTextBold: { fontSize: 9, textAlign: 'center', marginTop: 5, fontFamily: 'Helvetica-Bold' },
  decisionBox: { borderWidth: 1, borderColor: '#000', padding: 6, borderRadius: 4, width: '100%', marginBottom: 10 },
  decisionTitle: { fontFamily: 'Helvetica-Bold', textDecoration: 'underline', marginBottom: 4, fontSize: 9 },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  checkbox: { width: 8, height: 8, borderWidth: 1, borderColor: '#000', marginRight: 4 },
  checkboxFilled: { width: 8, height: 8, backgroundColor: '#000', marginRight: 4 },
  checkboxLabel: { fontSize: 8 },

  // =========================================================================
  // MODÈLE OFFICIEL PRIMAIRE (Relevé / Livret Togolais Bleu & Rouge)
  // =========================================================================
  primPage: {
    padding: 12,
    fontFamily: 'Helvetica',
    fontSize: 9,
    color: DARK_INK,
    backgroundColor: '#FFFFFF',
  },
  primOuterFrame: {
    borderWidth: 2,
    borderColor: ROYAL_BLUE,
    borderRadius: 12,
    padding: 2.5,
    backgroundColor: SOFT_BG,
    flex: 1,
  },
  primInnerFrame: {
    borderWidth: 1.2,
    borderColor: ROYAL_BLUE,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6.5,
    backgroundColor: SOFT_BG,
    flex: 1,
    justifyContent: 'space-between',
  },
  primClassBanner: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-end',
    marginBottom: 4,
  },
  primClassTitle: {
    fontSize: 14,
    fontFamily: 'Helvetica-Bold',
    color: ROYAL_BLUE,
    letterSpacing: 0.6,
    paddingBottom: 1.5,
  },
  primClassValue: {
    fontSize: 14.5,
    fontFamily: 'Helvetica-Bold',
    color: PURE_BLACK,
    paddingHorizontal: 6,
    textAlign: 'center',
  },
  primMetaGrid: {
    marginBottom: 5,
  },
  primMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  primMetaCellLeft: {
    width: '57%',
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingRight: 8,
  },
  primMetaCellRight: {
    width: '43%',
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  primMetaLabel: {
    fontSize: 9.2,
    fontFamily: 'Helvetica-Bold',
    color: DARK_INK,
    marginRight: 4,
    paddingBottom: 1.5,
  },
  primMetaDottedVal: {
    fontSize: 10.6,
    fontFamily: 'Helvetica-Bold',
    color: PURE_BLACK,
  },

  // Main rounded table container
  primTableBox: {
    borderWidth: 1.5,
    borderColor: DARK_INK,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#F8FBFF',
  },
  primTableHeader: {
    flexDirection: 'row',
    borderBottomWidth: 1.2,
    borderBottomColor: DARK_INK,
    backgroundColor: SOFT_HEADER_BG,
    minHeight: 42,
  },
  primThDisc: {
    width: '50%',
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 1.2,
    borderRightColor: DARK_INK,
    paddingHorizontal: 4,
  },
  primThDiscText: {
    fontSize: 16,
    fontFamily: 'Helvetica-Bold',
    color: ROYAL_BLUE,
    letterSpacing: 1,
  },
  primThCoef: {
    width: '5%',
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 1.2,
    borderRightColor: DARK_INK,
    paddingVertical: 2,
  },
  primThCoefLetter: {
    fontSize: 7.4,
    fontFamily: 'Helvetica-Bold',
    color: ROYAL_BLUE,
    lineHeight: 1.05,
  },
  primThComps: {
    width: '45%',
    flexDirection: 'column',
  },
  primThCompsTitleRow: {
    borderBottomWidth: 0.9,
    borderBottomColor: DARK_INK,
    paddingVertical: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primThCompsTitle: {
    fontSize: 11,
    fontFamily: 'Helvetica-Bold',
    color: CRIMSON_RED,
    letterSpacing: 1.2,
  },
  primThTermsRow: {
    flexDirection: 'row',
    borderBottomWidth: 0.9,
    borderBottomColor: DARK_INK,
  },
  primThTermBox: {
    width: '33.3333%',
    paddingVertical: 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 0.9,
    borderRightColor: DARK_INK,
  },
  primThTermText: {
    fontSize: 7.6,
    fontFamily: 'Helvetica-Bold',
    color: ROYAL_BLUE,
  },
  primThNumsRow: {
    flexDirection: 'row',
    flex: 1,
  },
  primThNumCell: {
    width: '11.1111%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 1.5,
    borderRightWidth: 0.7,
    borderRightColor: GRID_BORDER,
  },
  primThNumText: {
    fontSize: 9,
    fontFamily: 'Helvetica-Bold',
    color: CRIMSON_RED,
  },

  // Data rows
  primRow: {
    flexDirection: 'row',
    borderBottomWidth: 0.65,
    borderBottomColor: GRID_BORDER,
    minHeight: 17.4,
    alignItems: 'stretch',
  },
  primDiscCell: {
    width: '50%',
    paddingHorizontal: 5,
    justifyContent: 'center',
    borderRightWidth: 1.2,
    borderRightColor: DARK_INK,
  },
  primDiscText: {
    fontSize: 8.8,
    fontFamily: 'Helvetica-Bold',
    color: DARK_INK,
  },
  primDiscTextCompact: {
    fontSize: 8.1,
    fontFamily: 'Helvetica-Bold',
    color: DARK_INK,
  },
  primCoefCell: {
    width: '5%',
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 1.2,
    borderRightColor: DARK_INK,
  },
  primScoreCell: {
    width: '5%',
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 0.65,
    borderRightColor: GRID_BORDER,
  },
  primScoreText: {
    fontSize: 9.8,
    fontFamily: 'Helvetica-Bold',
    color: PURE_BLACK,
  },

  // Math grouped row (3 sub-rows) — Mathématiques sur UNE SEULE LIGNE (39% + 5% + 56%)
  primMathBlock: {
    flexDirection: 'row',
    borderBottomWidth: 0.65,
    borderBottomColor: GRID_BORDER,
  },
  primMathLeftLabel: {
    width: '39%',
    justifyContent: 'center',
    paddingLeft: 5,
    paddingRight: 2,
  },
  primMathBraceCol: {
    width: '5%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  primMathRightSubRows: {
    width: '56%',
    flexDirection: 'column',
  },
  primMathDiscCol: {
    width: '50%',
    flexDirection: 'row',
    borderRightWidth: 1.2,
    borderRightColor: DARK_INK,
    alignItems: 'stretch',
  },
  primMathSubDiscRow: {
    minHeight: 16.8,
    justifyContent: 'center',
    paddingLeft: 4,
    paddingRight: 4,
    borderBottomWidth: 0.55,
    borderBottomColor: '#CBD5E1',
  },
  primMathRightGrid: {
    width: '50%',
    flexDirection: 'column',
  },
  primMathGridRow: {
    flexDirection: 'row',
    minHeight: 16.8,
    borderBottomWidth: 0.55,
    borderBottomColor: GRID_BORDER,
  },

  // Summary rows (TOTAL, MOYENNE, RANG)
  primSummaryRow: {
    flexDirection: 'row',
    borderBottomWidth: 0.85,
    borderBottomColor: DARK_INK,
    backgroundColor: SOFT_HEADER_BG,
    minHeight: 18.8,
    alignItems: 'stretch',
  },
  primSummaryLabel: {
    fontSize: 9.5,
    fontFamily: 'Helvetica-Bold',
    color: CRIMSON_RED,
    letterSpacing: 0.4,
  },
  primSummaryValText: {
    fontSize: 9.4,
    fontFamily: 'Helvetica-Bold',
    color: PURE_BLACK,
  },
  primSummaryValTextCompact: {
    fontSize: 8.2,
    fontFamily: 'Helvetica-Bold',
    color: PURE_BLACK,
  },

  // Annual pill bar
  primAnnualPill: {
    marginTop: 5,
    borderWidth: 1.3,
    borderColor: DARK_INK,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#F8FBFF',
  },
  primAnnualHalf: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  primAnnualLabel: {
    fontSize: 9.4,
    fontFamily: 'Helvetica-Bold',
    color: CRIMSON_RED,
    marginRight: 4,
    paddingBottom: 1.5,
  },
  primAnnualValue: {
    fontSize: 10.5,
    fontFamily: 'Helvetica-Bold',
    color: PURE_BLACK,
  },

  // Bottom Observations & ADMIS
  primFooterColumns: {
    marginTop: 5,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  primFooterCol: {
    width: '48.5%',
    flexDirection: 'column',
  },
  primObsTitle: {
    fontSize: 8.9,
    fontFamily: 'Helvetica-Bold',
    color: DARK_INK,
    marginBottom: 2.5,
  },
  primObsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: 3,
  },
  primObsTerm: {
    fontSize: 8.3,
    fontFamily: 'Helvetica-Bold',
    color: DARK_INK,
    width: 63,
    paddingBottom: 1.5,
  },
  primObsDotted: {
    fontSize: 9.1,
    fontFamily: 'Helvetica-Bold',
    color: DARK_INK,
  },
  primObsDottedCompact: {
    fontSize: 8.2,
    fontFamily: 'Helvetica-Bold',
    color: DARK_INK,
  },
  primAdmisOuter: {
    marginTop: 3.5,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: ROYAL_BLUE,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FBFF',
  },
  primVisaBox: {
    marginTop: 3,
    borderWidth: 1.1,
    borderColor: '#334155',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: '#FFFFFF',
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  primVisaLeft: {
    flex: 1,
    flexDirection: 'column',
    justifyContent: 'space-between',
    paddingRight: 8,
    minHeight: 66,
  },
  primVisaLabel: {
    fontSize: 7.2,
    fontFamily: 'Helvetica-Bold',
    color: ROYAL_BLUE,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  primVisaSignatureImg: {
    width: 118,
    height: 34,
    objectFit: 'contain',
    marginBottom: 2,
  },
  primVisaName: {
    fontSize: 9.8,
    fontFamily: 'Helvetica-Bold',
    color: PURE_BLACK,
    paddingTop: 2,
  },
  primVisaStampImg: {
    width: 76,
    height: 76,
    objectFit: 'contain',
  },
  primAdmisTitle: {
    fontSize: 13,
    fontFamily: 'Helvetica-Bold',
    color: DARK_INK,
    letterSpacing: 1,
  },
  primAdmisChoiceWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  primAdmisChoice: {
    alignItems: 'center',
  },
  primAdmisBox: {
    width: 30,
    height: 17,
    borderWidth: 1,
    borderColor: CRIMSON_RED,
    borderRadius: 4,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    marginBottom: 1,
  },
  primAdmisBoxTick: {
    fontSize: 11,
    fontFamily: 'Helvetica-Bold',
    color: DARK_INK,
  },
  primAdmisChoiceLabel: {
    fontSize: 10.5,
    fontFamily: 'Helvetica-Bold',
    color: CRIMSON_RED,
  },
})

export type BulletinData = {
  level: 'primaire' | 'secondaire' | 'maternelle' | 'college' | 'lycee'
  student: { first_name: string; last_name: string; matricule: string }
  cls: { name: string }
  schoolName: string
  schoolStamp?: string | null
  schoolSignature?: string | null
  schoolDirector?: string | null
  academicYear: string
  termOrMonth: string

  // Secondary specific
  secondaryRows?: Array<{
    id: string; name: string; cScore: string; compScore: string; moy: number | null; coefficient: number; produit: number | null; appr: string; profName?: string
  }>
  totalCoef?: number
  totalProduct?: number
  termAvg?: string
  rank?: string
  totalStudents?: number | string
  stats?: { min: string; max: string; annual: string; t1?: string; t2?: string; annual_t3?: string }
  footerInfo?: { appreciation: string; decision: string }

  // Primary specific (legacy fields preserved + new template fields)
  primaryCategories?: Record<string, Array<{
    id: string; name: string; monthScores: Record<string, string>; avg: string; maxScore?: number
  }>>
  primaryRows?: Array<{
    key: string
    label: string
    mathGroup?: 'start' | 'middle' | 'end'
    coef: string
    monthScores: Record<string, string>
  }>
  primaryScale?: 10 | 20
  primaryTotalCoef?: string
  primaryExtras?: PrimaryBulletinExtras
  effectif?: string
  teacherName?: string
  entryDate?: string
  annualAvg?: string
  annualRank?: string
  months?: number[]
  monthTotals?: Record<string, string>
  monthAvgs?: Record<string, string>
  monthRanks?: Record<string, string>
}

function fmtCompact(raw?: string): string {
  if (!raw) return ''
  const num = Number(raw.replace(',', '.'))
  if (!isNaN(num)) {
    return num.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1').replace('.', ',')
  }
  return raw
}

function renderSecondaryTable(data: BulletinData) {
  return (
    <View style={styles.table}>
      <View style={styles.rowHeader}>
        <Text style={styles.colSubj}>MATIÈRES</Text>
        <Text style={styles.colScore}>{data.level === 'lycee' ? 'DEVOIR' : 'NOTE CL.'}</Text>
        <Text style={styles.colScore}>COMPO.</Text>
        <Text style={styles.colMoy}>MOY. /20</Text>
        <Text style={styles.colCoef}>COEF</Text>
        <Text style={styles.colProd}>PRODUIT</Text>
        <Text style={styles.colProf}>PROFESSEUR</Text>
        <Text style={styles.colAppr}>APPRÉCIATION</Text>
      </View>
      {data.secondaryRows?.map(row => (
        <View key={row.id} style={styles.row}>
          <Text style={[styles.colSubj, { fontFamily: 'Helvetica-Bold' }]}>{row.name}</Text>
          <Text style={styles.colScore}>{row.cScore}</Text>
          <Text style={styles.colScore}>{row.compScore}</Text>
          <Text style={styles.colMoy}>{row.moy !== null ? row.moy.toFixed(2) : ''}</Text>
          <Text style={styles.colCoef}>{row.coefficient}</Text>
          <Text style={styles.colProd}>{row.produit !== null ? row.produit.toFixed(2) : ''}</Text>
          <Text style={styles.colProf}>{row.profName || ''}</Text>
          <Text style={styles.colAppr}>{row.appr}</Text>
        </View>
      ))}
      <View style={styles.rowTotal}>
        <Text style={styles.colTotalLabelSec}>TOTAL</Text>
        <Text style={styles.colCoef}>{data.totalCoef}</Text>
        <Text style={styles.colProd}>{data.totalProduct?.toFixed(2)}</Text>
        <Text style={{ width: '44%' }}></Text>
      </View>
    </View>
  )
}

function SecondaryFooter({ data }: { data: BulletinData }) {
  const avg = parseFloat(data.termAvg || '0')
  return (
    <View>
      <View style={styles.statsBox}>
        <View style={styles.statItem}>
          <Text style={styles.statLabel}>{data.level === 'lycee' ? 'MOYENNE SEMESTRIELLE' : 'MOYENNE TRIMESTRIELLE'}</Text>
          <Text style={styles.statValue}>{data.termAvg} <Text style={styles.statSub}>/ 20</Text></Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statLabel}>RANG</Text>
          <Text style={styles.statValue}>{data.rank || '-'} <Text style={styles.statSub}>/ {data.totalStudents || '-'}</Text></Text>
        </View>
      </View>

      <View style={styles.statsGrid}>
        <View style={styles.gridItem}>
          <Text style={styles.statLabel}>Moyenne la plus faible</Text>
          <Text style={styles.statValue}>{data.stats?.min || '-'}</Text>
        </View>
        <View style={styles.gridItem}>
          <Text style={styles.statLabel}>Moyenne la plus forte</Text>
          <Text style={styles.statValue}>{data.stats?.max || '-'}</Text>
        </View>
        <View style={styles.gridItem}>
          <Text style={styles.statLabel}>Moyenne Annuelle</Text>
          <Text style={styles.statValue}>{data.stats?.annual || '-'}</Text>
        </View>
      </View>

      <View style={styles.signaturesRow}>
        <View style={styles.signBlock}>
          <Text style={styles.signTitle}>Le Professeur Principal</Text>
          <Text style={styles.signTextBold}>Appréciation :</Text>
          <Text style={styles.signText}>{data.footerInfo?.appreciation || ''}</Text>
        </View>
        <View style={styles.signBlock}>
          <View style={styles.decisionBox}>
            <Text style={styles.decisionTitle}>Décision du conseil</Text>
            <View style={styles.checkboxRow}><View style={avg >= 14 ? styles.checkboxFilled : styles.checkbox} /><Text style={styles.checkboxLabel}>Félicitations</Text></View>
            <View style={styles.checkboxRow}><View style={avg >= 12 && avg < 14 ? styles.checkboxFilled : styles.checkbox} /><Text style={styles.checkboxLabel}>Encouragements</Text></View>
            <View style={styles.checkboxRow}><View style={avg >= 10 && avg < 12 ? styles.checkboxFilled : styles.checkbox} /><Text style={styles.checkboxLabel}>Tableau d&apos;honneur</Text></View>
            <View style={styles.checkboxRow}><View style={avg > 0 && avg < 10 ? styles.checkboxFilled : styles.checkbox} /><Text style={styles.checkboxLabel}>Avertissement</Text></View>
          </View>
        </View>
        <View style={styles.signBlock}>
          <Text style={styles.signTitle}>Le Chef d&apos;Établissement</Text>
          <Text style={styles.signTextBold}>Décision :</Text>
          <Text style={styles.signText}>{data.footerInfo?.decision || ''}</Text>
        </View>
      </View>
    </View>
  )
}

function PrimaryOfficialPage({ data }: { data: BulletinData }) {
  const months = data.months || [1, 2, 3, 4, 5, 6, 7, 8, 9]
  const extras = data.primaryExtras || {}
  const rows = data.primaryRows || []

  const classDisplay = extras.classLabel || data.cls.name || ''
  const schoolDisplay = extras.schoolLabel || data.schoolName || ''
  const yearDisplay = (extras.academicYearLabel || data.academicYear || '').replace('-', ' / ')
  const studentDisplay = `${data.student.last_name || ''} ${data.student.first_name || ''}`.trim()
  const matriculeDisplay = extras.matricule || data.student.matricule || ''
  const entryDateDisplay = extras.entryDate || data.entryDate || ''
  const teacherDisplay = extras.teacherName || data.teacherName || ''
  const effectifDisplay = extras.effectif || data.effectif || ''
  const annualAvgDisplay = fmtCompact(extras.annualAvg || data.annualAvg || '')
  const annualRankDisplay = extras.annualRank || data.annualRank || ''

  const dirObs = extras.dirObs || ['', '', '']
  const masterObs = extras.masterObs || ['', '', '']
  const parentSign = extras.parentSign || ['', '', '']
  const admis = extras.admis || ''
  const totalCoefDisplay = data.primaryTotalCoef ?? sumPrimaryBulletinCoefs(rows.map(r => r.coef))
  const signatoryNameDisplay = (extras.signatoryName ?? data.schoolDirector ?? teacherDisplay ?? '').trim()

  // Grouper les 3 lignes Mathématiques (calcul_mental, probleme, calcul_ecrit) ensemble
  const renderRows: React.ReactNode[] = []
  let idx = 0
  while (idx < rows.length) {
    const r = rows[idx]
    if (r.mathGroup === 'start' && idx + 2 < rows.length) {
      const mathSubRows = [rows[idx], rows[idx + 1], rows[idx + 2]]
      renderRows.push(
        <View key="math-group" style={styles.primMathBlock}>
          <View style={styles.primMathDiscCol}>
            <View style={styles.primMathLeftLabel}>
              <Text style={[styles.primDiscText, { maxLines: 1 }]}>Mathématiques</Text>
            </View>
            <View style={styles.primMathBraceCol}>
              <Svg width="10" height="48" viewBox="0 0 12 60">
                <Path
                  d="M 10 2 C 5 2 5 10 5 20 C 5 27 2 29 1 30 C 2 31 5 33 5 40 C 5 50 5 58 10 58"
                  stroke={DARK_INK}
                  strokeWidth="1.3"
                  fill="none"
                />
              </Svg>
            </View>
            <View style={styles.primMathRightSubRows}>
              {mathSubRows.map((sub, sIdx) => (
                <View
                  key={sub.key}
                  style={[
                    styles.primMathSubDiscRow,
                    sIdx === 2 ? { borderBottomWidth: 0 } : {},
                  ]}
                >
                  <Text style={styles.primDiscText}>{sub.label}</Text>
                </View>
              ))}
            </View>
          </View>
          <View style={styles.primMathRightGrid}>
            {mathSubRows.map((sub, sIdx) => (
              <View
                key={sub.key}
                style={[
                  styles.primMathGridRow,
                  sIdx === 2 ? { borderBottomWidth: 0 } : {},
                ]}
              >
                <View style={[styles.primCoefCell, { width: '10%' }]}>
                  <Text style={styles.primScoreText}>{sub.coef}</Text>
                </View>
                {months.map((m, mIdx) => (
                  <View
                    key={m}
                    style={[
                      styles.primScoreCell,
                      { width: '10%' },
                      mIdx === 8 ? { borderRightWidth: 0 } : {},
                    ]}
                  >
                    <Text style={styles.primScoreText}>{fmtCompact(sub.monthScores[m])}</Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        </View>
      )
      idx += 3
      continue
    }

    renderRows.push(
      <View key={r.key} style={styles.primRow}>
        <View style={styles.primDiscCell}>
          <Text
            style={[
              r.label.length >= 45 ? styles.primDiscTextCompact : styles.primDiscText,
              { maxLines: 1 },
            ]}
          >
            {r.label}
          </Text>
        </View>
        <View style={styles.primCoefCell}>
          <Text style={styles.primScoreText}>{r.coef}</Text>
        </View>
        {months.map((m, mIdx) => (
          <View
            key={m}
            style={[
              styles.primScoreCell,
              mIdx === 8 ? { borderRightWidth: 0 } : {},
            ]}
          >
            <Text style={styles.primScoreText}>{fmtCompact(r.monthScores[m])}</Text>
          </View>
        ))}
      </View>
    )
    idx++
  }

  return (
    <Page size="A4" style={styles.primPage}>
      <View style={styles.primOuterFrame}>
        <View style={styles.primInnerFrame}>
          {/* En-tête CLASSE + Informations */}
          <View>
            <View style={styles.primClassBanner}>
              <Text style={styles.primClassTitle}>CLASSE : </Text>
              <DottedValueField
                value={classDisplay}
                textStyle={styles.primClassValue}
                ruleWidth={112}
                ruleColor={ROYAL_BLUE}
                center
                minWidth={112}
              />
            </View>

            <View style={styles.primMetaGrid}>
              <View style={styles.primMetaRow}>
                <View style={styles.primMetaCellLeft}>
                  <Text style={styles.primMetaLabel}>Ecole :</Text>
                  <DottedValueField
                    value={schoolDisplay}
                    textStyle={styles.primMetaDottedVal}
                    ruleWidth={268}
                  />
                </View>
                <View style={styles.primMetaCellRight}>
                  <Text style={styles.primMetaLabel}>Année Scolaire :</Text>
                  <DottedValueField
                    value={yearDisplay}
                    textStyle={styles.primMetaDottedVal}
                    ruleWidth={165}
                  />
                </View>
              </View>

              <View style={styles.primMetaRow}>
                <View style={styles.primMetaCellLeft}>
                  <Text style={styles.primMetaLabel}>Nom et Prénom(s) :</Text>
                  <DottedValueField
                    value={studentDisplay}
                    textStyle={styles.primMetaDottedVal}
                    ruleWidth={210}
                  />
                </View>
                <View style={styles.primMetaCellRight}>
                  <Text style={styles.primMetaLabel}>N° Matricule :</Text>
                  <DottedValueField
                    value={matriculeDisplay}
                    textStyle={styles.primMetaDottedVal}
                    ruleWidth={175}
                  />
                </View>
              </View>

              <View style={styles.primMetaRow}>
                <View style={styles.primMetaCellLeft}>
                  <Text style={styles.primMetaLabel}>Date d&apos;entrée :</Text>
                  <DottedValueField
                    value={entryDateDisplay}
                    textStyle={styles.primMetaDottedVal}
                    ruleWidth={230}
                  />
                </View>
                <View style={styles.primMetaCellRight}>
                  <Text style={styles.primMetaLabel}>Effectif :</Text>
                  <DottedValueField
                    value={effectifDisplay}
                    textStyle={styles.primMetaDottedVal}
                    ruleWidth={195}
                  />
                </View>
              </View>

              <View style={styles.primMetaRow}>
                <View style={{ width: '100%', flexDirection: 'row', alignItems: 'flex-end' }}>
                  <Text style={styles.primMetaLabel}>Chargé du cours :</Text>
                  <DottedValueField
                    value={teacherDisplay}
                    textStyle={styles.primMetaDottedVal}
                    ruleWidth={455}
                  />
                </View>
              </View>
            </View>

            {/* Tableau Principal */}
            <View style={styles.primTableBox}>
              {/* Header */}
              <View style={styles.primTableHeader}>
                <View style={styles.primThDisc}>
                  <Text style={styles.primThDiscText}>DISCIPLINES</Text>
                </View>
                <View style={styles.primThCoef}>
                  <Text style={styles.primThCoefLetter}>C</Text>
                  <Text style={styles.primThCoefLetter}>O</Text>
                  <Text style={styles.primThCoefLetter}>E</Text>
                  <Text style={styles.primThCoefLetter}>F</Text>
                </View>
                <View style={styles.primThComps}>
                  <View style={styles.primThCompsTitleRow}>
                    <Text style={styles.primThCompsTitle}>COMPOSITIONS</Text>
                  </View>
                  <View style={styles.primThTermsRow}>
                    <View style={styles.primThTermBox}>
                      <Text style={styles.primThTermText}>1er Trimestre</Text>
                    </View>
                    <View style={styles.primThTermBox}>
                      <Text style={styles.primThTermText}>2e Trimestre</Text>
                    </View>
                    <View style={[styles.primThTermBox, { borderRightWidth: 0 }]}>
                      <Text style={styles.primThTermText}>3e Trimestre</Text>
                    </View>
                  </View>
                  <View style={styles.primThNumsRow}>
                    {months.map((m, mIdx) => (
                      <View
                        key={m}
                        style={[
                          styles.primThNumCell,
                          mIdx === 8 ? { borderRightWidth: 0 } : {},
                        ]}
                      >
                        <Text style={styles.primThNumText}>{m}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              </View>

              {/* Discipline Rows */}
              {renderRows}

              {/* TOTAL / MOYENNE / RANG */}
              <View style={styles.primSummaryRow}>
                <View style={styles.primDiscCell}>
                  <Text style={styles.primSummaryLabel}>TOTAL</Text>
                </View>
                <View style={styles.primCoefCell}>
                  <Text style={styles.primSummaryValText}>{totalCoefDisplay}</Text>
                </View>
                {months.map((m, mIdx) => {
                  const totTxt = fmtCompact(data.monthTotals?.[m])
                  return (
                    <View key={m} style={[styles.primScoreCell, mIdx === 8 ? { borderRightWidth: 0 } : {}]}>
                      <Text
                        style={
                          totTxt.length >= 6 ? styles.primSummaryValTextCompact : styles.primSummaryValText
                        }
                      >
                        {totTxt}
                      </Text>
                    </View>
                  )
                })}
              </View>

              <View style={styles.primSummaryRow}>
                <View style={styles.primDiscCell}>
                  <Text style={styles.primSummaryLabel}>MOYENNE</Text>
                </View>
                <View style={styles.primCoefCell}>
                  <Text style={styles.primSummaryValText}></Text>
                </View>
                {months.map((m, mIdx) => {
                  const avgTxt = fmtCompact(data.monthAvgs?.[m])
                  return (
                    <View key={m} style={[styles.primScoreCell, mIdx === 8 ? { borderRightWidth: 0 } : {}]}>
                      <Text
                        style={[
                          avgTxt.length >= 6 ? styles.primSummaryValTextCompact : styles.primSummaryValText,
                          { color: ROYAL_BLUE },
                        ]}
                      >
                        {avgTxt}
                      </Text>
                    </View>
                  )
                })}
              </View>

              <View style={[styles.primSummaryRow, { borderBottomWidth: 0 }]}>
                <View style={styles.primDiscCell}>
                  <Text style={styles.primSummaryLabel}>RANG</Text>
                </View>
                <View style={styles.primCoefCell}>
                  <Text style={styles.primSummaryValText}></Text>
                </View>
                {months.map((m, mIdx) => {
                  const rkTxt = data.monthRanks?.[m] || ''
                  return (
                    <View key={m} style={[styles.primScoreCell, mIdx === 8 ? { borderRightWidth: 0 } : {}]}>
                      <Text
                        style={[
                          rkTxt.length >= 5 ? styles.primSummaryValTextCompact : styles.primSummaryValText,
                          { color: FOREST_GREEN },
                        ]}
                      >
                        {rkTxt}
                      </Text>
                    </View>
                  )
                })}
              </View>
            </View>
          </View>

          {/* Moy. Annuelle & Rang Annuel + Observations + ADMIS */}
          <View>
            <View style={styles.primAnnualPill}>
              <View style={styles.primAnnualHalf}>
                <Text style={styles.primAnnualLabel}>Moy. Annuelle :</Text>
                <DottedValueField
                  value={annualAvgDisplay}
                  textStyle={styles.primAnnualValue}
                  ruleWidth={175}
                  center
                />
              </View>
              <View style={styles.primAnnualHalf}>
                <Text style={styles.primAnnualLabel}>Rang Annuel :</Text>
                <DottedValueField
                  value={annualRankDisplay}
                  textStyle={[styles.primAnnualValue, { color: FOREST_GREEN }]}
                  ruleWidth={175}
                  center
                />
              </View>
            </View>

            <View style={styles.primFooterColumns}>
              {/* Colonne Gauche : Directeur & Signatures Parents */}
              <View style={styles.primFooterCol}>
                <Text style={styles.primObsTitle}>Observations générales du Directeur :</Text>
                {['1er Trimestre :', '2e Trimestre :', '3e Trimestre :'].map((lbl, i) => {
                  const val = dirObs[i] || ''
                  const pos = val ? isObservationPositive(val, true) : true
                  return (
                    <View key={lbl} style={styles.primObsRow}>
                      <Text style={styles.primObsTerm}>{lbl}</Text>
                      <DottedValueField
                        value={val}
                        textStyle={[
                          val.length > 34 ? styles.primObsDottedCompact : styles.primObsDotted,
                          val ? { color: pos ? FOREST_GREEN : CRIMSON_RED } : {},
                        ]}
                        ruleWidth={198}
                      />
                    </View>
                  )
                })}

                <Text style={[styles.primObsTitle, { marginTop: 4 }]}>Signatures du parent :</Text>
                {['1er Trimestre :', '2e Trimestre :', '3e Trimestre :'].map((lbl, i) => (
                  <View key={`ps-${lbl}`} style={styles.primObsRow}>
                    <Text style={styles.primObsTerm}>{lbl}</Text>
                    <DottedValueField
                      value={parentSign[i] || ''}
                      textStyle={styles.primObsDotted}
                      ruleWidth={198}
                    />
                  </View>
                ))}
              </View>

              {/* Colonne Droite : Maître & ADMIS */}
              <View style={styles.primFooterCol}>
                <Text style={styles.primObsTitle}>Observations générales du Maître :</Text>
                {['1er Trimestre :', '2e Trimestre :', '3e Trimestre :'].map((lbl, i) => {
                  const val = masterObs[i] || ''
                  const pos = val ? isObservationPositive(val, true) : true
                  return (
                    <View key={`mo-${lbl}`} style={styles.primObsRow}>
                      <Text style={styles.primObsTerm}>{lbl}</Text>
                      <DottedValueField
                        value={val}
                        textStyle={[
                          val.length > 34 ? styles.primObsDottedCompact : styles.primObsDotted,
                          val ? { color: pos ? FOREST_GREEN : CRIMSON_RED } : {},
                        ]}
                        ruleWidth={198}
                      />
                    </View>
                  )
                })}

                {/* Encadré Visa / Signature & Cachet (Directeur ou Maître) */}
                <View style={styles.primVisaBox}>
                  <View style={styles.primVisaLeft}>
                    <Text style={styles.primVisaLabel}>Visa / Signature &amp; Cachet</Text>
                    {data.schoolSignature ? (
                      <Image src={data.schoolSignature} style={styles.primVisaSignatureImg} />
                    ) : (
                      <View style={{ height: 20 }} />
                    )}
                    <View style={{ width: '100%', overflow: 'hidden' }}>
                      <DottedRule width={175} color="#94A3B8" />
                      <Text style={[styles.primVisaName, { maxLines: 1 }]}>
                        {signatoryNameDisplay || ' '}
                      </Text>
                    </View>
                  </View>
                  {data.schoolStamp ? (
                    <Image src={data.schoolStamp} style={styles.primVisaStampImg} />
                  ) : null}
                </View>

                <View style={styles.primAdmisOuter}>
                  <Text style={styles.primAdmisTitle}>ADMIS</Text>
                  <View style={styles.primAdmisChoiceWrap}>
                    <View style={styles.primAdmisChoice}>
                      <View
                        style={[
                          styles.primAdmisBox,
                          admis === 'oui' ? { borderColor: FOREST_GREEN, backgroundColor: '#F0FDF4' } : {},
                        ]}
                      >
                        {admis === 'oui' && (
                          <Svg width="14" height="12" viewBox="0 0 14 12">
                            <Path
                              d="M 2 6 L 5.5 9.5 L 12 2.5"
                              stroke={FOREST_GREEN}
                              strokeWidth="2.2"
                              fill="none"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </Svg>
                        )}
                      </View>
                      <Text style={[styles.primAdmisChoiceLabel, admis === 'oui' ? { color: FOREST_GREEN } : {}]}>
                        oui
                      </Text>
                    </View>
                    <View style={styles.primAdmisChoice}>
                      <View
                        style={[
                          styles.primAdmisBox,
                          admis === 'non' ? { borderColor: CRIMSON_RED, backgroundColor: '#FEF2F2' } : {},
                        ]}
                      >
                        {admis === 'non' && (
                          <Svg width="12" height="12" viewBox="0 0 12 12">
                            <Path
                              d="M 2.5 2.5 L 9.5 9.5 M 9.5 2.5 L 2.5 9.5"
                              stroke={CRIMSON_RED}
                              strokeWidth="2.2"
                              fill="none"
                              strokeLinecap="round"
                            />
                          </Svg>
                        )}
                      </View>
                      <Text style={styles.primAdmisChoiceLabel}>non</Text>
                    </View>
                  </View>
                </View>
              </View>
            </View>
          </View>
        </View>
      </View>
    </Page>
  )
}

export function BulletinPage({ data }: { data: BulletinData }) {
  if (data.level === 'primaire' || data.level === 'maternelle') {
    return <PrimaryOfficialPage data={data} />
  }

  return (
    <Page size="A4" style={styles.page}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.titleText}>RÉPUBLIQUE TOGOLAISE</Text>
          <Text style={styles.subtitleText}>Travail - Liberté - Patrie</Text>
        </View>
        <View style={styles.headerCol}>
          <Text style={styles.schoolName}>{data.schoolName}</Text>
          <Text style={styles.bulletinTitle}>
            {data.level === 'lycee'
              ? 'BULLETIN DE NOTES DU LYCÉE'
              : data.level === 'college'
                ? 'BULLETIN DE NOTES DU COLLÈGE'
                : 'BULLETIN DE NOTES'}
          </Text>
        </View>
        <View style={styles.headerRight}>
          <Text style={styles.yearText}>Année Scolaire : {data.academicYear}</Text>
          <Text style={styles.subtitleText}>{data.termOrMonth.replace(/_/g, ' ').toUpperCase()}</Text>
        </View>
      </View>

      <View style={styles.studentInfo}>
        <View style={styles.infoCol}>
          <Text style={styles.infoLabel}>Nom et Prénom(s)</Text>
          <Text style={styles.infoValue}>{data.student.last_name} {data.student.first_name}</Text>
        </View>
        <View style={styles.infoColCenter}>
          <Text style={styles.infoLabel}>Classe</Text>
          <Text style={styles.infoValue}>{data.cls.name}</Text>
        </View>
        <View style={styles.infoColRight}>
          <Text style={styles.infoLabel}>Matricule</Text>
          <Text style={styles.infoValue}>{data.student.matricule}</Text>
        </View>
      </View>

      {renderSecondaryTable(data)}
      <SecondaryFooter data={data} />
    </Page>
  )
}

export function BulletinDocument({ data }: { data: BulletinData }) {
  return (
    <Document>
      <BulletinPage data={data} />
    </Document>
  )
}
