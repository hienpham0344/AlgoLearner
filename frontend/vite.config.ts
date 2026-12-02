import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { backendFirstPlugin, offlineNotFoundPlugin } from './dev/backendFirstPlugin';
import { authDemoPlugin } from './dev/authDemoPlugin';
import { profileDemoPlugin } from './dev/profileDemoPlugin';
import { dashboardDemoPlugin } from './dev/dashboardDemoPlugin';
import { lessonsDemoPlugin } from './dev/lessonsDemoPlugin';
import { teacherPracticeDemoPlugin } from './dev/teacherPracticeDemoPlugin';
import { practiceDemoPlugin } from './dev/practiceDemoPlugin';
import { gradebookOverrideStudentDemoPlugin } from './dev/gradebookOverrideStudentDemoPlugin';
import { gradebookDemoPlugin } from './dev/gradebookDemoPlugin';

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  cacheDir: `node_modules/.vite-${mode}`,
  plugins: [
    react(),
    tailwindcss(),
    ...(mode === 'lessons-demo' ? [lessonsDemoPlugin()] : []),
    backendFirstPlugin(process.env.ALGOLEARN_API_TARGET || (mode === 'lessons-demo' ? 'http://127.0.0.1:19999' : 'http://127.0.0.1:8080')),
    authDemoPlugin(mode === 'auth-demo' ? 'demo' : 'backend-mock'),
    profileDemoPlugin(),
    dashboardDemoPlugin(),
    teacherPracticeDemoPlugin(),
    practiceDemoPlugin(),
    gradebookOverrideStudentDemoPlugin(),
    ...(mode === 'auth-demo' ? [gradebookDemoPlugin()] : []),
    offlineNotFoundPlugin(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  optimizeDeps: {
    // Prepare the lazy editor dependencies before the first workspace visit in dev.
    include: [
      '@monaco-editor/react',
      'monaco-editor/editor/editor.api.js',
      'monaco-editor/languages/definitions/java/register.js',
      'monaco-editor/languages/definitions/python/register.js',
    ],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/monaco-editor') || id.includes('@monaco-editor/react')) {
            return 'vendor-monaco';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 3000,
  },
}));
