import { useColorScheme } from 'react-native';

export interface Theme {
  dark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textDim: string;
  accent: string;
  border: string;
  good: string;
  warn: string;
  bad: string;
  wheel: string;
  mark: string;
}

const dark: Theme = {
  dark: true,
  bg: '#0b0d10',
  surface: '#1a1f27',
  surfaceAlt: '#12161c',
  text: '#e6edf3',
  textDim: '#9aa4b2',
  accent: '#2f81f7',
  border: '#2b323c',
  good: '#3fb950',
  warn: '#d29922',
  bad: '#f85149',
  wheel: '#6b7280',
  mark: '#f0883e',
};

const light: Theme = {
  dark: false,
  bg: '#f4f6f9',
  surface: '#ffffff',
  surfaceAlt: '#e9edf2',
  text: '#14181d',
  textDim: '#55606d',
  accent: '#0a64d6',
  border: '#c9d1da',
  good: '#1a7f37',
  warn: '#9a6700',
  bad: '#cf222e',
  wheel: '#6b7280',
  mark: '#d4620c',
};

export function useTheme(): Theme {
  return useColorScheme() === 'light' ? light : dark;
}
