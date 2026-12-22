import type { ImgHTMLAttributes } from "react";

export type AppImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & {
	src: string;
	alt: string;
	fill?: boolean;
	priority?: boolean;
	preload?: boolean;
	quality?: number;
	unoptimized?: boolean;
};

export default function AppImage({
	src,
	alt,
	fill,
	priority,
	preload,
	quality: _quality,
	unoptimized: _unoptimized,
	className = "",
	style,
	loading,
	decoding = "async",
	...rest
}: AppImageProps) {
	const fillClass = fill ? "absolute inset-0 h-full w-full" : "";
	const eager = Boolean(priority || preload);

	return (
		<img
			src={src}
			alt={alt}
			loading={eager ? "eager" : (loading ?? "lazy")}
			fetchPriority={eager ? "high" : undefined}
			decoding={decoding}
			className={`${fillClass} ${className}`.trim()}
			style={style}
			{...rest}
		/>
	);
}
