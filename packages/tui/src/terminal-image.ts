/** 终端图像能力占位。
 *
 * 课程 21 只实现文本渲染；图像协议（Kitty/iTerm2）、像素尺寸与降级显示在课程 22/24 补齐。
 */

export type ImageProtocol = "kitty" | "iterm2" | null;

export interface TerminalCapabilities {
	images: ImageProtocol;
	trueColor: boolean;
	hyperlinks: boolean;
}

export interface CellDimensions {
	widthPx: number;
	heightPx: number;
}

export interface ImageDimensions {
	widthPx: number;
	heightPx: number;
}

export interface ImageRenderOptions {
	maxWidthCells?: number;
	maxHeightCells?: number;
	preserveAspectRatio?: boolean;
	imageId?: number;
	filename?: string;
	mimeType?: string;
	moveCursor?: boolean;
	data?: string;
}

let capabilities: TerminalCapabilities = { images: null, trueColor: true, hyperlinks: true };

export function getCapabilities(): TerminalCapabilities {
	return capabilities;
}

export function setCapabilities(next: TerminalCapabilities): void {
	capabilities = next;
}

export function setCapabilityOverrides(_overrides: Partial<TerminalCapabilities>): void {}

export function isImageLine(_line: string): boolean {
	return false;
}

export function setCellDimensions(_dimensions: CellDimensions): void {}

let cellDimensions: CellDimensions | undefined;

export function getCellDimensions(): CellDimensions {
	return cellDimensions ?? { widthPx: 8, heightPx: 16 };
}

let nextImageId = 1;

export function allocateImageId(): number {
	return nextImageId++;
}

export function getImageDimensions(_data: string, _mimeType?: string): ImageDimensions | undefined {
	return undefined;
}

export function deleteKittyImage(_imageId: number): string {
	return "";
}

export function deleteAllKittyImages(): string {
	return "";
}

export function getKittyImageMetadata(_line: string): { imageId: number; columns: number; rows: number } | undefined {
	return undefined;
}

export interface KittyImagePlacement {
	imageId: number;
	transmissionGeneration: number;
	transmissionBytes: number;
	estimatedDecodedBytes: number;
	sequence: string;
	replacementLine: string;
}

export function getKittyImagePlacement(_line: string): KittyImagePlacement | undefined {
	return undefined;
}

export function deleteAllKittyPlacements(): string {
	return "";
}

export function cropKittyImageLine(line: string, _hiddenRows: number, _visibleRows: number): string {
	return line;
}

export interface RenderedImage {
	sequence: string;
	imageId?: number;
	rows: number;
}

export function renderImage(
	_data: string,
	_dimensions?: ImageDimensions,
	_options?: ImageRenderOptions,
): RenderedImage | undefined {
	return undefined;
}

export function hyperlink(text: string, url: string): string {
	return `\x1b]8;;${url}\x1b\\${text}\x1b]8;;\x1b\\`;
}

export function imageFallback(mimeType: string, _dimensions?: ImageDimensions, filename?: string): string {
	return `[image: ${filename ?? mimeType}]`;
}
