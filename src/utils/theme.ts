import type {TextStyle} from 'react-native';

export const PALETTES = {
  dark: {
    canvas: '#181B1A', surface: '#202423', strong: '#2A302E', text: '#F0F4F2',
    secondary: '#B8C5BF', muted: '#9EAEA7', accent: '#76D7BA', onAccent: '#10241D',
    up: '#7DD9A9', down: '#F4AEB4', warning: '#F5CE84', divider: '#363E3A',
    outline: '#71857C', scrim: 'rgba(0,0,0,0.64)',
  },
  light: {
    canvas: '#F4F7F5', surface: '#FFFFFF', strong: '#E7EFEB', text: '#18241F',
    secondary: '#364840', muted: '#4D6057', accent: '#136652', onAccent: '#FFFFFF',
    up: '#1C6748', down: '#9E3041', warning: '#754600', divider: '#CFD9D3',
    outline: '#65786F', scrim: 'rgba(0,0,0,0.48)',
  },
  amoled: {
    canvas: '#000000', surface: '#101412', strong: '#19201C', text: '#F0F4F2',
    secondary: '#B8C5BF', muted: '#9EAEA7', accent: '#76D7BA', onAccent: '#10241D',
    up: '#7DD9A9', down: '#F4AEB4', warning: '#F5CE84', divider: '#303934',
    outline: '#65786F', scrim: 'rgba(0,0,0,0.72)',
  },
};

export const SPACING = {tiny: 4, small: 8, medium: 12, page: 16, section: 24};
export const RADIUS = {control: 8, group: 12, sheet: 16};
const financial: TextStyle = {fontVariant: ['tabular-nums']};
export const TYPOGRAPHY = {
  title: {fontSize: 24, fontWeight: '600'},
  section: {fontSize: 16, fontWeight: '600'},
  body: {fontSize: 16},
  meta: {fontSize: 14},
  caption: {fontSize: 12, fontWeight: '500'},
  nominal: {...financial, fontSize: 16, fontWeight: '600'},
  quote: {...financial, fontSize: 22, fontWeight: '600'},
  change: {...financial, fontSize: 14},
  amount: {...financial, fontSize: 36, fontWeight: '600'},
} satisfies Record<string, TextStyle>;
