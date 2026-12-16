export const locales = {
  en: {
    appName: "AtithiFlow CRM",
    tagline: "Banquet, Cafe, Hotel & Workforce OS",
    tapIn: "Tap In (NFC / Biometric / QR)",
    timetable: "My Timetable",
    liveCommands: "Live Floor Commands",
  },
  hi: {
    appName: "अतिथिफ्लो CRM",
    tagline: "बैंक्वेट, कैफे, होटल और स्टाफ प्रबंधन",
    tapIn: "टैप-इन हाजिरी (NFC / बायोमेट्रिक)",
    timetable: "मेरा टाइमटेबल",
    liveCommands: "लाइव फ्लोर कमांड",
  },
} as const;

export type LocaleCode = keyof typeof locales;
