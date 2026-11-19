export default function NotFoundPage() {
    const location = useLocation();

    return (
        <main className="min-h-full flex flex-col items-center justify-center gap-4 p-8 text-center">
            <span className="i-hugeicons-location-offline-01 text-5xl opacity-60" />
            <h1 className="text-4xl font-700">404</h1>
            <p className="text-sm opacity-80">
                页面 <code className="font-mono">{location.pathname}</code> 不存在
            </p>
            <Link className="flex items-center gap-1 text-sm text-[#646cff] underline hover:text-[#535bf2]" to="/">
                <span className="i-hugeicons-arrow-left-01" />
                返回首页
            </Link>
        </main>
    );
}
