export default function Loading() {
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="h-20 bg-white border-b border-gray-200" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 animate-pulse">
        <div className="h-8 w-64 bg-gray-200 rounded-lg mb-3" />
        <div className="h-4 w-96 max-w-full bg-gray-200/80 rounded mb-8" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="rounded-2xl border border-gray-200 bg-white overflow-hidden">
              <div className="h-48 bg-gray-200/80" />
              <div className="p-5 space-y-3">
                <div className="h-4 w-24 bg-gray-200 rounded" />
                <div className="h-5 w-4/5 bg-gray-200 rounded" />
                <div className="h-4 w-1/2 bg-gray-200/80 rounded" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
