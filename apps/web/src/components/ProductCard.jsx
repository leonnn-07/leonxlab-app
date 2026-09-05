import { ArrowRight, CheckCircle2 } from 'lucide-react';

export default function ProductCard({ title, description, price, features, isPopular }) {
  return (
    <div className={`relative bg-white border ${isPopular ? 'border-electric shadow-xl shadow-electric/10' : 'border-gray-200 shadow-sm hover:shadow-md'} rounded-3xl p-8 flex flex-col h-full transition-all duration-300`}>
      {isPopular && (
        <span className="absolute -top-3 left-8 bg-electric text-white text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider">
          Paling Laris
        </span>
      )}
      
      <div className="mb-6">
        <h3 className="text-2xl font-bold tracking-tight text-gray-900">{title}</h3>
        <p className="text-sm text-gray-500 mt-2 line-clamp-2">{description}</p>
      </div>

      <div className="mb-8">
        <span className="text-4xl font-extrabold tracking-tight text-gray-900">{price}</span>
      </div>

      <ul className="flex-1 space-y-4 mb-8 text-sm text-gray-600">
        {features.map((feature, index) => (
          <li key={index} className="flex items-start">
            <CheckCircle2 className="w-5 h-5 mr-3 text-electric shrink-0" />
            <span>{feature}</span>
          </li>
        ))}
      </ul>

      <button className={`w-full flex items-center justify-center gap-2 font-semibold py-3.5 px-4 rounded-xl transition-all duration-200 ${isPopular ? 'bg-electric text-white hover:bg-blue-700' : 'bg-gray-50 text-dark hover:bg-gray-100'}`}>
        Tambah ke Keranjang
        <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
}