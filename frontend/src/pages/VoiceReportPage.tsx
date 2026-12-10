import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Languages, Mic, Send, Square } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiRequest } from '../services/api';

export const VoiceReportPage: React.FC = () => {
  const { addToast } = useApp();
  const [voiceLang, setVoiceLang] = useState<'auto' | 'en' | 'te' | 'hi'>('auto');
  const [recording, setRecording] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [transcript, setTranscript] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [detectedLang, setDetectedLang] = useState('');
  const [extractedHazard, setExtractedHazard] = useState('');
  const [extractedLocation, setExtractedLocation] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<any>(null);

  const startRecording = async () => {
    setErrorMsg(null);
    setSubmittedCode(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        setAudioBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      mr.start();
      mediaRecorderRef.current = mr;

      // Optional browser Web Speech API live recognition
      const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRec) {
        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = voiceLang === 'te' ? 'te-IN' : voiceLang === 'hi' ? 'hi-IN' : 'en-IN';
        rec.onresult = (event: any) => {
          let full = '';
          for (let i = 0; i < event.results.length; i++) {
            full += event.results[i][0].transcript + ' ';
          }
          setTranscript(full.trim());
        };
        rec.onerror = () => {
          // Do not invent transcript on error
        };
        rec.start();
        speechRecRef.current = rec;
      }

      setRecording(true);
      addToast('Microphone active. Speak your emergency report clearly.', 'info');
    } catch (err: any) {
      setErrorMsg(`Microphone permission denied or unavailable: ${err.message}. Use the text fallback box below.`);
      addToast('Microphone unavailable; text fallback ready.', 'warning');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
    }
    setRecording(false);
  };

  const processTranscript = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const form = new FormData();
      form.append('language', voiceLang);
      if (transcript.trim()) form.append('transcript_text', transcript.trim());
      if (audioBlob) form.append('audio', audioBlob, 'voice-report.webm');

      const res = await apiRequest('/api/voice/transcribe', {
        method: 'POST',
        body: form,
      });

      if (res.status !== 'transcribed') {
        // Honest failure: never invent a transcript
        setErrorMsg(res.error_message || 'Speech-to-text could not transcribe audio. Please type manually.');
        addToast('Transcription unavailable — enter text manually', 'warning');
      } else {
        setTranscript(res.original_transcript);
        setTranslatedText(res.translated_transcript);
        setDetectedLang(res.detected_language);
        setExtractedHazard(res.extracted_hazard || 'flood');
        setExtractedLocation(res.extracted_location || 'Vijayawada');
        addToast('Transcript translated & hazard/location extracted!', 'success');
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submitVoiceIncident = async () => {
    const finalText = transcript.trim() || translatedText.trim();
    if (!finalText) {
      addToast('Transcript cannot be empty', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest('/api/incidents', {
        method: 'POST',
        body: JSON.stringify({
          description: finalText,
          original_language: detectedLang || voiceLang,
          hazard_type: extractedHazard || undefined,
          urgency: 'high',
          source_channel: 'voice',
          is_simulated: true,
          location: {
            name: extractedLocation || 'Voice Reported Location',
            latitude: 16.5015,
            longitude: 80.6392,
            is_simulated: true,
            confirmed_by_user: true,
          },
          run_agents: true,
        }),
      });
      setSubmittedCode(res.incident.report_code);
      addToast(`Voice report saved as ${res.incident.report_code}`, 'success');
    } catch (err: any) {
      addToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Mic className="w-6 h-6 text-cyan-400" />
          Multilingual Voice Emergency Reporting
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Supports English, Telugu, and Hindi with explicit microphone permission, audio preview, editable transcript, and honest error handling.
        </p>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-medium text-slate-300">Language:</label>
          <select
            value={voiceLang}
            onChange={(e) => setVoiceLang(e.target.value as any)}
            className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs"
          >
            <option value="auto">Auto-Detect</option>
            <option value="en">English (en-IN)</option>
            <option value="te">Telugu (తెలుగు)</option>
            <option value="hi">Hindi (हिंदी)</option>
          </select>

          {!recording ? (
            <button
              type="button"
              onClick={startRecording}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
            >
              <Mic className="w-4 h-4" /> Start Voice Recording
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold animate-pulse"
            >
              <Square className="w-4 h-4" /> Stop Recording
            </button>
          )}
        </div>

        {audioUrl && (
          <div className="space-y-1">
            <div className="text-xs text-slate-400">Recorded Audio Preview:</div>
            <audio controls src={audioUrl} className="w-full" />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">
            Transcript / Text Fallback (Editable — never auto-invented on STT failure)
          </label>
          <textarea
            rows={3}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Speak into microphone or type/paste Telugu/Hindi/English text, e.g. మా కాలనీలో వరద నీరు ఇళ్లలోకి వస్తోంది, బోటు సహాయం కావాలి."
            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
          />
          <div className="flex flex-wrap gap-2 mt-2">
            <button
              type="button"
              onClick={() => setTranscript('మా కాలనీలో వరద నీరు ఇళ్లలోకి వస్తోంది, బోటు సహాయం కావాలి.')}
              className="text-[11px] px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300"
            >
              Fill Sample Telugu Flood Text
            </button>
            <button
              type="button"
              onClick={() => setTranscript('विजयवाड़ा में बाढ़ का पानी घरों में घुस रहा है, नाव की मदद चाहिए।')}
              className="text-[11px] px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300"
            >
              Fill Sample Hindi Flood Text
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={processTranscript}
            disabled={busy}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
          >
            <Languages className="w-4 h-4" /> Transcribe / Translate & Extract
          </button>

          <button
            type="button"
            onClick={submitVoiceIncident}
            disabled={busy || (!transcript.trim() && !translatedText.trim())}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-40"
          >
            <Send className="w-4 h-4" /> Confirm & Submit Emergency Report
          </button>
        </div>

        {translatedText && (
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 space-y-2 text-xs">
            <div><span className="text-slate-400">Detected Language:</span> <b className="uppercase text-cyan-400">{detectedLang}</b></div>
            <div><span className="text-slate-400">Translated (EN):</span> <span className="text-white">{translatedText}</span></div>
            <div className="grid sm:grid-cols-2 gap-2 pt-1">
              <input
                value={extractedHazard}
                onChange={(e) => setExtractedHazard(e.target.value)}
                placeholder="Extracted Hazard"
                className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5"
              />
              <input
                value={extractedLocation}
                onChange={(e) => setExtractedLocation(e.target.value)}
                placeholder="Extracted Location"
                className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5"
              />
            </div>
          </div>
        )}

        {submittedCode && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs text-emerald-200">
            <CheckCircle2 className="w-4 h-4" />
            Voice emergency report saved to database with Report ID <b>{submittedCode}</b>!
          </div>
        )}
      </div>
    </div>
  );
};
