export type FilterType =
  | "pixel_sort"
  | "neon_pixel"
  | "invert"
  | "hue_shift"
  | "saturation"
  | "contrast"
  | "brightness"
  | "gaussian_blur"
  | "sharpen"
  | "posterize"
  | "solarize"
  | "pixelate"
  | "mirror"
  | "rotate"
  | "grain";

export type ParamValue = number | string | boolean;

export type ParamSpec =
  | { kind: "int"; min: number; max: number; default: number }
  | { kind: "float"; min: number; max: number; default: number }
  | { kind: "enum"; choices: string[]; default: string }
  | { kind: "bool"; default: boolean };

export type FilterSchema = Record<string, ParamSpec>;

export interface FilterGene {
  id: string;
  type: FilterType;
  params: Record<string, ParamValue>;
}

export interface Pipeline {
  id: string;
  genes: FilterGene[];
  picks: number;
  age: number;
  parents: string[];
}

export interface Population {
  pipelines: Pipeline[];
  generation: number;
}

export interface FilterDef {
  schema: FilterSchema;
  apply: (src: ImageData, params: Record<string, ParamValue>) => ImageData;
}
