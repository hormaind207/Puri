/** @type {import('next').NextConfig} */
const nextConfig = {
  // / → public/index.html (푸리 본체). App Router page보다 명시적 리다이렉트 유지용
  async redirects() {
    return [{ source: "/", destination: "/index.html", permanent: false }];
  },
};

export default nextConfig;
