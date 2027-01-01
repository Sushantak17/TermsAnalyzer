import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Load the exporter with the app, but cache its library independently across releases.
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: 'report-library', test: /node_modules[/\\]jspdf[/\\]/ }] },
      },
    },
  },
})
