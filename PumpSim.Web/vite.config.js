import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Dev:   npm run dev      -> http://localhost:5173 (calls to /api go to the .NET API on :5000)
// Build: npm run build    -> files go to ../PumpSim.Api/wwwroot so `dotnet run` serves everything
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:5000' } },
  build: { outDir: '../PumpSim.Api/wwwroot', emptyOutDir: true },
})
