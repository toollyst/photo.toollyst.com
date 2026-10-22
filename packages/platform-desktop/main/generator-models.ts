import type { GeneratorModel } from '@photo/platform';

/*
 * The models the app's generator runs, pinned in the app itself: the
 * window asks for one by its id and never says where its files come from.
 * The same as the engine's catalog (its `needs: ['native']` models); the
 * desktop E2E checks they agree.
 */

/** FLUX.2 [klein] 4B (Apache-2.0): see the engine's FLUX2_KLEIN_4B. */
const FLUX2_KLEIN_4B: GeneratorModel = {
  id: 'flux2-klein-4b-q4-1',
  files: [
    {
      name: 'flux-2-klein-4b-Q4_0.gguf',
      url: 'https://huggingface.co/leejet/FLUX.2-klein-4B-GGUF/resolve/3b1f5a9dc3abb32238b053aeb3d823c30afdacbd/flux-2-klein-4b-Q4_0.gguf',
      sha256:
        'd1023499ef3f2f82ff7c50e6778495195c1b6cc34835741778868428111f9ff4',
      bytes: 2_460_378_560,
      role: 'diffusion',
    },
    {
      name: 'Qwen3-4B-Q4_K_M.gguf',
      url: 'https://huggingface.co/unsloth/Qwen3-4B-GGUF/resolve/22c9fc8a8c7700b76a1789366280a6a5a1ad1120/Qwen3-4B-Q4_K_M.gguf',
      sha256:
        'f6f851777709861056efcdad3af01da38b31223a3ba26e61a4f8bf3a2195813a',
      bytes: 2_497_281_312,
      role: 'text-encoder',
    },
    {
      name: 'vae.safetensors',
      url: 'https://huggingface.co/black-forest-labs/FLUX.2-klein-4B/resolve/e7b7dc27f91deacad38e78976d1f2b499d76a294/vae/diffusion_pytorch_model.safetensors',
      sha256:
        'ca70d2202afe6415bdbcb8793ba8cd99fd159cfe6192381504d6c4d3036e0f04',
      bytes: 168_120_878,
      role: 'vae',
    },
  ],
};

export const GENERATOR_MODELS: readonly GeneratorModel[] = [FLUX2_KLEIN_4B];
