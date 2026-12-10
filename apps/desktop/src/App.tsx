// SPDX-License-Identifier: GPL-3.0-or-later
import { invoke, isTauri } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';

interface AppInfo {
  name: string;
  version: string;
}

export function App() {
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    invoke<AppInfo>('app_info')
      .then(setInfo)
      .catch(() => {
        setInfo(null);
      });
  }, []);

  return (
    <main>
      <h1>HerreraTV</h1>
      {info && <p>v{info.version}</p>}
    </main>
  );
}
