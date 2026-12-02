/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  images: { unoptimized: true },
  reactStrictMode: false,
  // relative asset paths so the exported game also runs from a sub-folder
  assetPrefix: process.env.RELATIVE_ASSETS ? './' : undefined,
};
export default nextConfig;
