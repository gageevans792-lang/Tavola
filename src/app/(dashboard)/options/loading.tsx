export default function OptionsLoading() {
  return (
    <div className="flex flex-1 flex-col overflow-hidden animate-pulse">
      <div className="h-14 border-b border-[#E2E8F0] bg-white" />
      <div className="flex-1 bg-[#F8F9FA] p-4 sm:p-8 space-y-6">
        <div className="bg-white border border-[#E2E8F0] px-8 py-10 max-w-2xl">
          <div className="h-5 w-48 bg-[#E2E8F0] rounded mb-4" />
          <div className="h-3 w-full max-w-md bg-[#E2E8F0] rounded mb-2" />
          <div className="h-3 w-72 bg-[#E2E8F0] rounded" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-white border border-[#E2E8F0] p-6">
              <div className="h-3 w-24 bg-[#E2E8F0] rounded mb-3" />
              <div className="h-4 w-40 bg-[#E2E8F0] rounded mb-2" />
              <div className="h-3 w-full bg-[#E2E8F0] rounded" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
