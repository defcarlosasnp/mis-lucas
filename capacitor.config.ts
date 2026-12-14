import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'cl.defcarlos.mislucas',
  appName: 'Mis Lucas',
  webDir: 'dist',
  android: { backgroundColor: '#0b0f0d' },
  plugins: {
    LocalNotifications: { smallIcon: 'ic_stat_lucas', iconColor: '#2fd38a' },
  },
};

export default config;
