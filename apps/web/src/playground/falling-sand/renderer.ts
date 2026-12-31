import type { FallingSandEngine } from "./engine";
import type { DirtyRect } from "./types";

const VERTEX_SHADER_SRC = `#version 300 es
out vec2 vUv;
void main() {
	// Fullscreen triangle via gl_VertexID (no vertex buffer needed).
	float x = float((gl_VertexID & 1) << 2) - 1.0;
	float y = float((gl_VertexID & 2) << 1) - 1.0;
	vUv = vec2(x * 0.5 + 0.5, 0.5 - y * 0.5);
	gl_Position = vec4(x, y, 0.0, 1.0);
}`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision mediump float;
uniform sampler2D uGrid;
in vec2 vUv;
out vec4 fragColor;
void main() {
	fragColor = texture(uGrid, vUv);
}`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
	const shader = gl.createShader(type);
	if (!shader) throw new Error("Failed to create WebGL shader.");
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
		const log = gl.getShaderInfoLog(shader) ?? "Unknown shader error";
		gl.deleteShader(shader);
		throw new Error(`Shader compilation failed: ${log}`);
	}
	return shader;
}

/**
 * Hardware-accelerated pixel-grid renderer using WebGL2 `texSubImage2D` with
 * `UNPACK_ROW_LENGTH` / `UNPACK_SKIP_PIXELS` / `UNPACK_SKIP_ROWS` for zero-copy
 * dirty-rectangle uploads directly from the padded simulation framebuffer.
 *
 * Automatically falls back to a zero-copy Canvas2D `putImageData` dirty-rect
 * renderer on environments without WebGL2.
 */
export class FallingSandRenderer {
	readonly canvas: HTMLCanvasElement;
	readonly mode: "webgl2" | "canvas2d";

	private gl: WebGL2RenderingContext | null = null;
	private program: WebGLProgram | null = null;
	private texture: WebGLTexture | null = null;
	private vao: WebGLVertexArrayObject | null = null;
	private contextLost = false;
	private needsFullUpload = true;

	private ctx2d: CanvasRenderingContext2D | null = null;
	private imageData: ImageData | null = null;
	private imageDataBuffer: ArrayBufferLike | null = null;

	private texCols = 0;
	private texRows = 0;
	private drawWidth = 0;
	private drawHeight = 0;

	private readonly onContextLost: (e: Event) => void;
	private readonly onContextRestored: () => void;

	constructor(canvas: HTMLCanvasElement) {
		this.canvas = canvas;
		this.onContextLost = (event: Event) => {
			event.preventDefault();
			this.contextLost = true;
		};
		this.onContextRestored = () => {
			this.contextLost = false;
			if (this.gl) {
				this.initWebGLResources(this.gl);
				this.texCols = 0;
				this.texRows = 0;
				this.needsFullUpload = true;
			}
		};

		const gl = canvas.getContext("webgl2", {
			alpha: false,
			antialias: false,
			depth: false,
			stencil: false,
			preserveDrawingBuffer: false,
			powerPreference: "high-performance",
		});

		if (gl) {
			try {
				this.initWebGLResources(gl);
				this.gl = gl;
				this.mode = "webgl2";
				canvas.addEventListener("webglcontextlost", this.onContextLost);
				canvas.addEventListener("webglcontextrestored", this.onContextRestored);
				return;
			} catch {
				// Fall through cleanly to Canvas2D if shader/program init fails.
			}
		}

		const ctx2d = canvas.getContext("2d", { alpha: false });
		if (!ctx2d) {
			throw new Error("Unable to acquire WebGL2 or Canvas2D rendering context.");
		}
		ctx2d.imageSmoothingEnabled = false;
		this.ctx2d = ctx2d;
		this.mode = "canvas2d";
	}

	private initWebGLResources(gl: WebGL2RenderingContext): void {
		const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
		const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
		const program = gl.createProgram();
		if (!program) {
			gl.deleteShader(vs);
			gl.deleteShader(fs);
			throw new Error("Failed to create WebGL program.");
		}
		gl.attachShader(program, vs);
		gl.attachShader(program, fs);
		gl.linkProgram(program);
		gl.deleteShader(vs);
		gl.deleteShader(fs);

		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			const log = gl.getProgramInfoLog(program) ?? "Unknown link error";
			gl.deleteProgram(program);
			throw new Error(`Program link failed: ${log}`);
		}

		const texture = gl.createTexture();
		if (!texture) {
			gl.deleteProgram(program);
			throw new Error("Failed to create WebGL texture.");
		}

		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		gl.useProgram(program);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);

		const loc = gl.getUniformLocation(program, "uGrid");
		if (loc) gl.uniform1i(loc, 0);

		this.program = program;
		this.texture = texture;
		this.vao = vao;
	}

	syncSize(cols: number, rows: number, cell: number): void {
		const safeCols = Math.max(1, cols | 0);
		const safeRows = Math.max(1, rows | 0);
		const safeCell = Math.max(1, cell | 0);

		if (this.mode === "webgl2") {
			const targetW = safeCols * safeCell;
			const targetH = safeRows * safeCell;
			if (this.drawWidth !== targetW || this.drawHeight !== targetH) {
				this.drawWidth = targetW;
				this.drawHeight = targetH;
				this.canvas.width = targetW;
				this.canvas.height = targetH;
				if (this.gl && !this.contextLost) {
					this.gl.viewport(0, 0, targetW, targetH);
				}
				this.needsFullUpload = true;
			}
		} else {
			// Canvas2D backing buffer matches grid dimensions 1:1; CSS pixelated scales cleanly.
			if (this.canvas.width !== safeCols || this.canvas.height !== safeRows) {
				this.canvas.width = safeCols;
				this.canvas.height = safeRows;
				if (this.ctx2d) this.ctx2d.imageSmoothingEnabled = false;
				this.needsFullUpload = true;
			}
		}
	}

	present(engine: FallingSandEngine, dirty: DirtyRect): void {
		if (!dirty.dirty && !this.needsFullUpload) return;

		if (this.mode === "webgl2") {
			this.presentWebGL2(engine, dirty);
		} else {
			this.presentCanvas2D(engine, dirty);
		}
	}

	private presentWebGL2(engine: FallingSandEngine, dirty: DirtyRect): void {
		const gl = this.gl;
		if (!gl || this.contextLost || !this.texture || !this.program) return;

		const cols = engine.cols;
		const rows = engine.rows;
		const stride = engine.stride;

		gl.bindTexture(gl.TEXTURE_2D, this.texture);

		if (this.texCols !== cols || this.texRows !== rows) {
			this.texCols = cols;
			this.texRows = rows;
			gl.pixelStorei(gl.UNPACK_ROW_LENGTH, stride);
			gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 1);
			gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 1);
			gl.texImage2D(
				gl.TEXTURE_2D,
				0,
				gl.RGBA,
				cols,
				rows,
				0,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				engine.pixelBytes,
			);
			this.needsFullUpload = false;
		} else if (this.needsFullUpload) {
			gl.pixelStorei(gl.UNPACK_ROW_LENGTH, stride);
			gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 1);
			gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 1);
			gl.texSubImage2D(
				gl.TEXTURE_2D,
				0,
				0,
				0,
				cols,
				rows,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				engine.pixelBytes,
			);
			this.needsFullUpload = false;
		} else if (dirty.dirty) {
			const w = dirty.maxX - dirty.minX + 1;
			const h = dirty.maxY - dirty.minY + 1;
			gl.pixelStorei(gl.UNPACK_ROW_LENGTH, stride);
			gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, dirty.minX + 1);
			gl.pixelStorei(gl.UNPACK_SKIP_ROWS, dirty.minY + 1);
			gl.texSubImage2D(
				gl.TEXTURE_2D,
				0,
				dirty.minX,
				dirty.minY,
				w,
				h,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				engine.pixelBytes,
			);
		}

		gl.useProgram(this.program);
		gl.bindVertexArray(this.vao);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}

	private presentCanvas2D(engine: FallingSandEngine, dirty: DirtyRect): void {
		const ctx = this.ctx2d;
		if (!ctx) return;

		if (!this.imageData || this.imageDataBuffer !== engine.pixels.buffer) {
			const clamped = new Uint8ClampedArray(engine.pixels.buffer);
			this.imageData = new ImageData(clamped, engine.stride, engine.rows + 2);
			this.imageDataBuffer = engine.pixels.buffer;
			this.needsFullUpload = true;
		}

		if (this.needsFullUpload) {
			ctx.putImageData(this.imageData, -1, -1, 1, 1, engine.cols, engine.rows);
			this.needsFullUpload = false;
		} else if (dirty.dirty) {
			const w = dirty.maxX - dirty.minX + 1;
			const h = dirty.maxY - dirty.minY + 1;
			ctx.putImageData(this.imageData, -1, -1, dirty.minX + 1, dirty.minY + 1, w, h);
		}
	}

	destroy(): void {
		if (this.mode === "webgl2") {
			this.canvas.removeEventListener("webglcontextlost", this.onContextLost);
			this.canvas.removeEventListener("webglcontextrestored", this.onContextRestored);
		}
		if (this.gl) {
			if (this.texture) this.gl.deleteTexture(this.texture);
			if (this.program) this.gl.deleteProgram(this.program);
			if (this.vao) this.gl.deleteVertexArray(this.vao);
			this.texture = null;
			this.program = null;
			this.vao = null;
			this.gl = null;
		}
		this.ctx2d = null;
		this.imageData = null;
		this.imageDataBuffer = null;
	}
}
