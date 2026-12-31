import React from 'react';
import ReactDOM from 'react-dom/client';
import { LibraryRepository } from './data/libraryRepository';
import { MusicRepository } from './source/musicRepository';
import { VkSessionManager } from './source/vkSessionManager';
import { VkSourceProvider } from './source/vkSourceProvider';
import { PlayerApp } from './ui/PlayerApp';
import './index.css';

const vkSessionManager = new VkSessionManager();
const vkProvider = new VkSourceProvider(vkSessionManager);
const repository = new MusicRepository(vkProvider);
const libraryRepository = new LibraryRepository(repository);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PlayerApp
      repository={repository}
      libraryRepository={libraryRepository}
      vkSessionManager={vkSessionManager}
    />
  </React.StrictMode>
);
