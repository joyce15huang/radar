/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Schedule imports send a resized photo or a PDF to a server action.
    serverActions: { bodySizeLimit: "5mb" },
  },
};

export default nextConfig;
