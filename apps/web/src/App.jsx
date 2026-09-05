import Navbar from './components/Navbar';
import ProductCard from './components/ProductCard';

function App() {
  const products = [
    {
      title: "WhatsApp API Bot",
      description: "Sistem bot otomatis dengan integrasi SQLite dan Multi-Device.",
      price: "Rp 499k",
      features: ["Auto-responder cerdas", "Integrasi Database Lokal", "Tanpa biaya bulanan (Self-hosted)"],
      isPopular: false
    },
    {
      title: "AI Automation System",
      description: "Agen AI lokal berbasis LLM untuk ekstraksi data & laporan.",
      price: "Rp 1.2M",
      features: ["Model AI Lokal (Privasi 100%)", "Otomatisasi Laporan", "Setup Streamlit Interface"],
      isPopular: true
    },
    {
      title: "Custom Web App",
      description: "Pengembangan full-stack web app, photobooth, atau dashboard.",
      price: "Custom",
      features: ["React / Vue / Next.js", "Integrasi Payment Gateway", "Desain UI/UX Modern"],
      isPopular: false
    }
  ];

  return (
    <div className="min-h-screen bg-white relative">
      {/* Grid Pattern Background overlay */}
      <div className="fixed inset-0 bg-grid-pattern opacity-60 pointer-events-none z-0"></div>
      
      <Navbar />
      
      <main className="relative z-10 pt-32 pb-20 px-6 max-w-7xl mx-auto">
        {/* Hero Section */}
        <div className="text-center max-w-3xl mx-auto mb-20 mt-10">
          <h1 className="text-5xl md:text-6xl font-extrabold tracking-tight text-dark mb-6 leading-tight">
            Solusi Digital & <br/>
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-electric to-blue-400">
              Otomatisasi Cerdas
            </span>
          </h1>
          <p className="text-lg text-gray-500 mb-10 leading-relaxed">
            Tingkatkan efisiensi bisnis Anda dengan ekosistem perangkat lunak modern. Dari bot API hingga integrasi kecerdasan buatan.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <button className="bg-electric text-white px-8 py-4 rounded-xl font-semibold hover:bg-blue-700 transition-colors shadow-lg shadow-electric/20 w-full sm:w-auto">
              Mulai Project Baru
            </button>
            <button className="bg-white border border-gray-200 text-dark px-8 py-4 rounded-xl font-semibold hover:bg-gray-50 transition-colors w-full sm:w-auto">
              Lihat Portofolio
            </button>
          </div>
        </div>

        {/* Products Section */}
        <div id="produk" className="pt-10">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold tracking-tight mb-4">Layanan Unggulan</h2>
            <p className="text-gray-500">Pilih solusi yang paling sesuai dengan kebutuhan sistem Anda.</p>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {products.map((product, index) => (
              <ProductCard key={index} {...product} />
            ))}
          </div>
        </div>
      </main>

      {/* Minimal Footer */}
      <footer className="relative z-10 border-t border-gray-100 bg-white/80 backdrop-blur-md mt-10">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-sm text-gray-400">© 2026 LeonxLab. All rights reserved.</p>
          <div className="flex gap-6 text-sm font-medium text-gray-500">
            <a href="#" className="hover:text-dark">Instagram</a>
            <a href="#" className="hover:text-dark">GitHub</a>
            <a href="#" className="hover:text-dark">LinkedIn</a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
