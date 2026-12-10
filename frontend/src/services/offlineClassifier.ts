export interface OfflineClassificationResult {
  hazard_type: string;
  confidence: number;
  urgency: 'critical' | 'high' | 'medium' | 'low';
  indicators: string[];
  assistance_requested: string;
  note: string;
}

const HAZARD_RULES: Record<string, string[]> = {
  flood: ['flood', 'flooding', 'waterlog', 'inundat', 'river', 'dam', 'submerged', 'boat', 'వరద', 'నీరు', 'బోటు', 'बाढ़', 'पानी', 'नाव'],
  cyclone: ['cyclone', 'hurricane', 'typhoon', 'storm surge', 'coastal gale', 'తుఫాను', 'చక్రवात'],
  storm: ['storm', 'thunderstorm', 'lightning', 'hail', 'squall', 'rainstorm', 'వర్షం', 'तूफान', 'बारिश'],
  tornado: ['tornado', 'twister', 'funnel cloud', 'whirlwind'],
  fire: ['fire', 'smoke', 'blaze', 'wildfire', 'burning', 'flames', 'అగ్ని', 'మంటలు', 'आग'],
  earthquake: ['earthquake', 'tremor', 'seismic', 'quake', 'aftershock', 'భూకంపం', 'भूकंप'],
  landslide: ['landslide', 'mudslide', 'rockfall', 'slope collapse', 'కొండచరియలు', 'भूस्खलन'],
  tsunami: ['tsunami', 'tidal wave', 'sea surge', 'సునామీ', 'सुनामी'],
  industrial_accident: ['chemical', 'gas leak', 'toxic', 'factory', 'industrial', 'explosion', 'spill'],
  water_emergency: ['drowning', 'capsized', 'swept away', 'canal', 'well rescue', 'water rescue'],
};

export function classifyEmergencyOffline(
  description: string,
  hintHazard?: string,
  isSos?: boolean
): OfflineClassificationResult {
  const lower = (description || '').toLowerCase();
  const matches: Record<string, string[]> = {};

  for (const [hazard, keywords] of Object.entries(HAZARD_RULES)) {
    const found = keywords.filter((kw) => lower.includes(kw.toLowerCase()));
    if (found.length > 0) {
      matches[hazard] = found;
    }
  }

  let hazard = hintHazard && HAZARD_RULES[hintHazard] ? hintHazard : 'flood';
  let indicators: string[] = ['rule_fallback'];
  let confidence = 0.6;

  const matchedKeys = Object.keys(matches);
  if (matchedKeys.length > 0) {
    hazard = matchedKeys.sort((a, b) => matches[b].length - matches[a].length)[0];
    indicators = matches[hazard];
    confidence = Math.min(0.95, 0.72 + indicators.length * 0.07);
  } else if (hintHazard && HAZARD_RULES[hintHazard]) {
    hazard = hintHazard;
    indicators = ['user_selected_hazard'];
    confidence = 0.78;
  }

  let urgency: OfflineClassificationResult['urgency'] = 'medium';
  if (
    isSos ||
    ['trapped', 'critical', 'sos', 'drowning', 'collapsed', 'చిక్కుకున్నారు', 'फंसे'].some((w) => lower.includes(w))
  ) {
    urgency = 'critical';
  } else if (
    ['flood', 'fire', 'cyclone', 'tsunami', 'earthquake'].includes(hazard) ||
    ['urgent', 'help', 'rescue', 'entering houses', 'సహాయం', 'मदद', 'बचाव'].some((w) => lower.includes(w))
  ) {
    urgency = 'high';
  }

  const needs: string[] = [];
  for (const [k, label] of [
    ['boat', 'Rescue Boat'],
    ['బోటు', 'Rescue Boat'],
    ['नाव', 'Rescue Boat'],
    ['water', 'Drinking Water'],
    ['food', 'Food Packets'],
    ['medic', 'Medical Aid'],
    ['ambulance', 'Ambulance'],
    ['fire', 'Fire Tender'],
    ['shelter', 'Evacuation Shelter'],
  ]) {
    if (lower.includes(k) && !needs.includes(label)) {
      needs.push(label);
    }
  }

  let note = 'Offline rule-based classification completed locally on device.';
  if (hazard === 'earthquake') {
    note += ' Reminder: Earthquakes cannot be predicted beforehand; follow Drop, Cover, and Hold On.';
  }

  return {
    hazard_type: hazard,
    confidence: Number(confidence.toFixed(2)),
    urgency,
    indicators,
    assistance_requested: needs.join(', ') || 'Emergency assessment',
    note,
  };
}
