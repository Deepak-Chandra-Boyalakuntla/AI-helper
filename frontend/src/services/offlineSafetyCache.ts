import { LanguageCode } from '../translations';

export interface OfflineSafetyGuide {
  hazard: string;
  title: Record<LanguageCode, string>;
  steps: Record<LanguageCode, string[]>;
  sourceNote: string;
}

export const OFFICIAL_HELPLINES = [
  { label: 'National Emergency (ERSS)', number: '112' },
  { label: 'Ambulance', number: '108' },
  { label: 'Fire & Rescue', number: '101' },
  { label: 'Police', number: '100' },
  { label: 'NDMA Disaster Helpline', number: '1078' },
];

export const OFFLINE_SAFETY_GUIDES: OfflineSafetyGuide[] = [
  {
    hazard: 'flood',
    title: {
      en: 'Flood Preparedness & Survival',
      te: 'వరద భద్రత మరియు రక్షణ సూచనలు',
      hi: 'बाढ़ सुरक्षा और बचाव निर्देश',
    },
    steps: {
      en: [
        'Move immediately to higher ground or upper floors; do not wait for water to enter.',
        'Turn off main electrical breakers and gas valves if flooding approaches your home.',
        'Never walk, swim, or drive through moving floodwater (15 cm can knock an adult down).',
        'Drink only boiled, chlorinated, or sealed bottled water.',
      ],
      te: [
        'వెంటనే ఎత్తైన ప్రదేశానికి లేదా పై అంతస్తుకు వెళ్లండి.',
        'ఇంట్లోకి నీరు వస్తుంటే విద్యుత్ మెయిన్ స్విచ్ మరియు గ్యాస్ వాల్వ్ ఆఫ్ చేయండి.',
        'ప్రవహించే వరద నీటిలో నడవకండి లేదా వాహనాలు నడపకండి.',
        'మరిగించిన లేదా క్లోరినేట్ చేసిన సురక్షిత నీటినే తాగండి.',
      ],
      hi: [
        'तुरंत ऊंचे स्थान या ऊपरी मंजिल पर जाएं; पानी भरने का इंतजार न करें।',
        'घर में पानी घुसने पर मुख्य बिजली स्विच और गैस वाल्व बंद कर दें।',
        'बहते बाढ़ के पानी में न चलें, न तैरें और न ही गाड़ी चलाएं।',
        'केवल उबला हुआ या सुरक्षित बोतलबंद पानी ही पिएं।',
      ],
    },
    sourceNote: 'Cached NDMA/ResQNet Preparedness Reference (Available Offline)',
  },
  {
    hazard: 'cyclone',
    title: {
      en: 'Cyclone & Severe Storm',
      te: 'తుఫాను మరియు తీవ్ర గాలుల భద్రత',
      hi: 'चक्रवात और तेज तूफान सुरक्षा',
    },
    steps: {
      en: [
        'Stay indoors away from glass windows and doors; shelter in an interior room.',
        'Keep battery torch, power bank, medicines, ID documents, and dry food sealed in waterproof bags.',
        'Unplug electrical appliances and watch out for downed power lines after the storm passes.',
      ],
      te: [
        'అద్దాల కిటికీలు మరియు తలుపులకు దూరంగా ఇంట్లోనే సురక్షిత గదిలో ఉండండి.',
        'టార్చ్, పవర్ బ్యాంక్, మందులు మరియు పొడి ఆహారాన్ని వాటర్‌ప్రూఫ్ సంచిలో సిద్ధంగా ఉంచండి.',
        'విద్యుత్ ఉపకరణాలను అన్‌ప్లగ్ చేయండి మరియు తెగిపడిన విద్యుత్ తీగల పట్ల జాగ్రత్త వహించండి.',
      ],
      hi: [
        'कांच की खिड़कियों और दरवाजों से दूर घर के अंदरूनी हिस्से में रहें।',
        'टॉर्च, पावर बैंक, दवाइयां, दस्तावेज और सूखा भोजन वॉटरप्रूफ बैग में रखें।',
        'बिजली के उपकरण बंद रखें और तूफान के बाद टूटे बिजली के तारों से दूर रहें।',
      ],
    },
    sourceNote: 'Cached IMD/NDMA Cyclone Preparedness Reference (Available Offline)',
  },
  {
    hazard: 'fire',
    title: {
      en: 'Fire & Toxic Smoke',
      te: 'అగ్నిప్రమాదం మరియు పొగ భద్రత',
      hi: 'आग और जहरीले धुएं से सुरक्षा',
    },
    steps: {
      en: [
        'Evacuate immediately using stairs — NEVER use elevators.',
        'Stay low to the floor below smoke and cover nose/mouth with a damp cloth.',
        'Touch closed doors gently with the back of your hand before opening; if hot, use an alternate exit.',
      ],
      te: [
        'వెంటనే మెట్ల ద్వారా బయటకు వెళ్లండి — లిఫ్ట్‌ను ఎప్పుడూ ఉపయోగించకండి.',
        'పొగ కింద నేలకు దగ్గరగా వంగి నడవండి; ముక్కుకు తడి గుడ్డ కట్టుకోండి.',
        'మూసి ఉన్న తలుపును చేతి వెనుక భాగంతో తాకి వేడిగా ఉంటే మరో మార్గం ద్వారా బయటపడండి.',
      ],
      hi: [
        'तुरंत सीढ़ियों से बाहर निकलें — लिफ्ट का उपयोग कभी न करें।',
        'धुएं से बचने के लिए जमीन के पास झुककर चलें और गीले कपड़े से मुंह ढकें।',
        'बंद दरवाजे को खोलने से पहले हाथ के पिछले हिस्से से छूकर जांचें; गर्म होने पर दूसरा रास्ता चुनें।',
      ],
    },
    sourceNote: 'Cached Fire Safety Reference (Available Offline)',
  },
  {
    hazard: 'earthquake',
    title: {
      en: 'Earthquake Response (Cannot Be Predicted)',
      te: 'భూకంప రక్షణ (ముందుగా అంచనా వేయలేము)',
      hi: 'भूकंप सुरक्षा (पूर्वानुमान संभव नहीं)',
    },
    steps: {
      en: [
        'Note: Neither AI nor science can accurately predict earthquakes beforehand.',
        'During shaking: DROP to hands and knees, COVER head/neck under sturdy furniture, HOLD ON.',
        'After shaking stops, evacuate carefully, avoid damaged buildings, and expect aftershocks.',
      ],
      te: [
        'గమనిక: భూకంపాలను AI లేదా శాస్త్రం ముందుగా ఖచ్చితంగా అంచనా వేయలేవు.',
        'కంపనాల సమయంలో: మోకాళ్లపై వంగి, బలమైన బల్ల కింద తల/మెడ దాచుకుని గట్టిగా పట్టుకోండి.',
        'కంపనాలు ఆగిన తర్వాత దెబ్బతిన్న భవనాల నుండి దూరంగా బహిరంగ ప్రదేశానికి వెళ్లండి.',
      ],
      hi: [
        'ध्यान दें: न तो AI और न ही विज्ञान भूकंप की सटीक भविष्यवाणी कर सकता है।',
        'झटकों के दौरान: झुकें (DROP), मजबूत मेज के नीचे सिर ढकें (COVER) और कसकर पकड़ें (HOLD ON)।',
        'झटके रुकने के बाद क्षतिग्रस्त इमारतों से दूर खुले स्थान पर जाएं और आफ्टरशॉक से सावधान रहें।',
      ],
    },
    sourceNote: 'Cached Seismic Safety Reference (Available Offline)',
  },
];

const SNAPSHOT_KEY = 'resqnet_cached_safety_snapshot';

export interface CachedOperationalSnapshot {
  updatedAt: string;
  alerts: any[];
  shelters: any[];
}

export function saveOperationalSnapshot(alerts: any[], shelters: any[]): void {
  try {
    const payload: CachedOperationalSnapshot = {
      updatedAt: new Date().toISOString(),
      alerts,
      shelters,
    };
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function loadOperationalSnapshot(): CachedOperationalSnapshot | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    return raw ? (JSON.parse(raw) as CachedOperationalSnapshot) : null;
  } catch {
    return null;
  }
}
