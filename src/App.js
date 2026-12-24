import React, { Suspense } from 'react';
import { MantineProvider } from '@mantine/core';
import './App.css';
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Home, NoPage } from "./pages";
import { LoadingScreen } from './components';
import { MainLayout } from './layout/main';
import { lazyPage } from './utils/lazyPage';

// Heavy pages (3D, AR, markdown) are downloaded only when they are opened.
const VRB = lazyPage(() => import('./pages/vr/VRB'));
const SnapAR = lazyPage(() => import('./pages/snap/SnapAR'));
const DetailView = lazyPage(() => import('./components/detailView/DetailView'));

const App = () => {
  return (
    <MantineProvider theme={{ primaryColor: 'dark' }}>
      <BrowserRouter>
        <Suspense fallback={<LoadingScreen />}>
        <Routes>
          <Route exact path="/" element={<MainLayout><Home /></MainLayout>} />
          <Route exact path="/view/:id" element={<MainLayout><Home /></MainLayout>} />
          <Route exact path="/snapar/:lensID" element={<MainLayout><SnapAR /></MainLayout>} />
          <Route exact path="/more/:id" element={<MainLayout><DetailView /></MainLayout>} />
          <Route exact path="/vr" element={<VRB />} />
          <Route path="*" element={<NoPage />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
    </MantineProvider>
  );
}

export default App