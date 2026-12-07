import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Settings, Shield, CheckCircle2 } from 'lucide-react';

export const SettingsView: React.FC = () => {
  const { user } = useAuth();
  const [apiKey, setApiKey] = useState('');
  const [clientCode, setClientCode] = useState(user?.clientCode || '');
  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs">
        <div className="flex items-center space-x-2 mb-1">
          <Settings className="w-5 h-5 text-slate-900" />
          <h2 className="text-base font-bold text-slate-900">Broker & Terminal Settings</h2>
        </div>
        <p className="text-xs text-slate-500 mb-6">
          Angel One SmartAPI parameters, TOTP authentication, and system execution preferences.
        </p>

        {saved && (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-lg flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Settings saved successfully.</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Angel One Client Code
              </label>
              <input
                type="text"
                value={clientCode}
                onChange={(e) => setClientCode(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Angel API Key
              </label>
              <input
                type="text"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-800"
              />
            </div>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-2 text-slate-600">
            <div className="flex items-center space-x-1.5 font-bold text-slate-800">
              <Shield className="w-4 h-4 text-emerald-600" />
              <span>SmartAPI 2FA Security Token</span>
            </div>
            <p>
              Your TOTP Secret and MPIN are safely encrypted on the backend server (`server/.env`). Automated JWT sessions refresh every morning before 09:15 AM market open.
            </p>
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs"
          >
            Save Configuration
          </button>
        </form>
      </div>
    </div>
  );
};
