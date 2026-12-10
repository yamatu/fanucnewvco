export default function Loading() {
  return (
    <div className="min-h-screen bg-white">
      <div className="h-20 bg-white border-b border-gray-200" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 animate-pulse">
        <div className="h-4 w-64 bg-gray-200 rounded mb-6" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
          <div className="aspect-square max-h-[460px] w-full rounded-2xl bg-gray-100" />
          <div className="space-y-4">
            <div className="h-5 w-28 bg-gray-200 rounded" />
            <div className="h-8 w-4/5 bg-gray-200 rounded-lg" />
            <div className="h-6 w-36 bg-gray-200 rounded" />
            <div className="h-24 w-full bg-gray-100 rounded-xl" />
            <div className="h-12 w-full bg-gray-200 rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}
