import { v4 as uuid } from "uuid";
import { FILTERS, FILTER_TYPES } from "./filters";
import type {
  FilterGene,
  FilterType,
  ParamSpec,
  ParamValue,
  Pipeline,
  Population,
} from "./types";
import { chance, gauss, pick, rand, randFloat, randInt } from "./rng";

const PARAM_DRIFT_P = 0.4;
const SWAP_TYPE_P = 0.05;
const INSERT_P = 0.08;
const DELETE_P = 0.05;
const REORDER_P = 0.05;
const DUPLICATE_P = 0.05;
const MIN_GENES = 1;
const MAX_GENES = 6;
const DEFAULT_SEED_LEN = 3;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function randomParamValue(spec: ParamSpec): ParamValue {
  switch (spec.kind) {
    case "int": return randInt(spec.min, spec.max);
    case "float": return randFloat(spec.min, spec.max);
    case "enum": return pick(spec.choices);
    case "bool": return rand() < 0.5;
  }
}

function randomParams(type: FilterType): Record<string, ParamValue> {
  const schema = FILTERS[type].schema;
  const out: Record<string, ParamValue> = {};
  for (const [k, spec] of Object.entries(schema)) {
    out[k] = randomParamValue(spec);
  }
  return out;
}

function driftParam(value: ParamValue, spec: ParamSpec): ParamValue {
  if (!chance(PARAM_DRIFT_P)) return value;
  switch (spec.kind) {
    case "int": {
      const range = spec.max - spec.min;
      const drifted = (value as number) + gauss(0, range * 0.1);
      return Math.round(clamp(drifted, spec.min, spec.max));
    }
    case "float": {
      const range = spec.max - spec.min;
      const drifted = (value as number) + gauss(0, range * 0.1);
      return clamp(drifted, spec.min, spec.max);
    }
    case "enum":
      return chance(0.3) ? pick(spec.choices) : value;
    case "bool":
      return chance(0.3) ? !(value as boolean) : value;
  }
}

function driftGene(gene: FilterGene): FilterGene {
  const schema = FILTERS[gene.type].schema;
  const newParams: Record<string, ParamValue> = {};
  for (const [k, spec] of Object.entries(schema)) {
    newParams[k] = driftParam(gene.params[k], spec);
  }
  return { ...gene, params: newParams };
}

export function randomGene(): FilterGene {
  const type = pick(FILTER_TYPES);
  return { id: uuid(), type, params: randomParams(type) };
}

export function randomPipeline(length?: number): Pipeline {
  const n = length ?? randInt(1, DEFAULT_SEED_LEN + 1);
  const genes: FilterGene[] = [];
  for (let i = 0; i < n; i++) genes.push(randomGene());
  return { id: uuid(), genes, picks: 0, age: 0, parents: [] };
}

export function seedPopulation(size: number): Population {
  const pipelines: Pipeline[] = [];
  for (let i = 0; i < size; i++) pipelines.push(randomPipeline());
  return { pipelines, generation: 0 };
}

function mutatePipeline(parent: Pipeline): Pipeline {
  let genes = parent.genes.map(driftGene);

  if (chance(SWAP_TYPE_P) && genes.length > 0) {
    const idx = randInt(0, genes.length - 1);
    genes[idx] = randomGene();
  }
  if (chance(INSERT_P) && genes.length < MAX_GENES) {
    const idx = randInt(0, genes.length);
    genes = [...genes.slice(0, idx), randomGene(), ...genes.slice(idx)];
  }
  if (chance(DELETE_P) && genes.length > MIN_GENES) {
    const idx = randInt(0, genes.length - 1);
    genes = [...genes.slice(0, idx), ...genes.slice(idx + 1)];
  }
  if (chance(REORDER_P) && genes.length >= 2) {
    const i = randInt(0, genes.length - 1);
    let j = randInt(0, genes.length - 1);
    if (j === i) j = (j + 1) % genes.length;
    [genes[i], genes[j]] = [genes[j], genes[i]];
  }
  if (chance(DUPLICATE_P) && genes.length > 0 && genes.length < MAX_GENES) {
    const idx = randInt(0, genes.length - 1);
    const copy: FilterGene = { ...genes[idx], id: uuid() };
    genes = [...genes.slice(0, idx + 1), copy, ...genes.slice(idx + 1)];
  }

  return {
    id: uuid(),
    genes,
    picks: 0,
    age: 0,
    parents: [parent.id],
  };
}

function fitness(p: Pipeline): number {
  return p.picks + 0.25 * p.age;
}

function weightedPick(pool: Pipeline[]): Pipeline {
  const weights = pool.map((p) => Math.max(0.01, fitness(p)));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

export function nextGeneration(pop: Population, popSize: number): Population {
  const liked = pop.pipelines.filter((p) => p.picks > 0);
  if (liked.length === 0) {
    return { ...seedPopulation(popSize), generation: pop.generation + 1 };
  }
  const survivors = liked.map((p) => ({ ...p, age: p.age + 1, picks: 0 }));
  const children: Pipeline[] = [];
  const slotsForChildren = Math.max(0, popSize - survivors.length - 1);
  for (let i = 0; i < slotsForChildren; i++) {
    const parent = weightedPick(survivors);
    children.push(mutatePipeline(parent));
  }
  const fresh = randomPipeline();
  return {
    pipelines: [...survivors, ...children, fresh].slice(0, popSize),
    generation: pop.generation + 1,
  };
}

export function describeGene(gene: FilterGene): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(gene.params)) {
    if (typeof v === "number") {
      parts.push(`${k}=${Number.isInteger(v) ? v : v.toFixed(2)}`);
    } else {
      parts.push(`${k}=${v}`);
    }
  }
  return parts.length ? `${gene.type}(${parts.join(",")})` : gene.type;
}

export function describePipeline(p: Pipeline): string {
  return p.genes.map(describeGene).join(" → ");
}
