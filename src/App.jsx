import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import DirectoryPage from './pages/DirectoryPage';
import AthletePage from './pages/AthletePage';
import AthleteControlPage from './pages/AthleteControlPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<DirectoryPage />} />
        <Route path="/:slug" element={<AthletePage />} />
        <Route path="/:slug/controle" element={<AthleteControlPage />} />
      </Routes>
    </BrowserRouter>
  );
}
