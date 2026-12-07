"""Clipped PPO on the motor readout of a fixed recurrent connectome."""
import copy
import numpy as np


class SamplingPolicy:
    def __init__(self, model, rng, scale):
        self.model = model
        self.live = model.live
        self.rng = rng
        self.scale = scale
        self.samples = []

    def step(self, observation, state):
        _, state = self.model.step(observation, state)
        features = state[self.model.motor]
        mean = self.model.decoder @ features
        latent = mean + self.scale * self.rng.standard_normal(len(mean))
        self.samples.append((features, mean, latent))
        return np.tanh(latent), state


def train_ppo(initial, arena, seeds, steps, updates, rng, scale=.20):
    """Fit a linear critic and update the Gaussian actor on freshly collected data."""
    model = copy.deepcopy(initial)
    critic = np.zeros(len(model.motor)+1)
    for _ in range(updates):
        batches = []
        for seed in seeds:
            policy = SamplingPolicy(model,rng,scale)
            episode, _ = arena.run(policy,seed,steps)
            features, means, latents = map(np.stack, zip(*policy.samples))
            distances = np.array(episode["trace"])[:,0]
            rewards = np.diff(distances,prepend=0.)
            rewards[-1] += episode["score"] - distances[-1]
            inputs = np.c_[features,np.ones(len(features))]
            values = inputs @ critic
            residuals = rewards + .99*np.r_[values[1:],0.] - values
            advantages = np.zeros_like(values)
            carry = 0.
            for t in reversed(range(len(values))):
                carry = residuals[t]+.99*.95*carry
                advantages[t] = carry
            batches.append((features,means,latents,advantages,advantages+values))
        features, old, latents, adv, returns = map(np.concatenate,zip(*batches))
        inputs = np.c_[features,np.ones(len(features))]
        adv = (adv-adv.mean())/(adv.std()+1e-8)
        for _ in range(4):
            mean = features @ model.decoder.T
            log_ratio = (((latents-old)**2-(latents-mean)**2).sum(axis=1))/(2*scale**2)
            ratio = np.exp(np.clip(log_ratio,-20,20))
            active = np.where(adv>=0,ratio<=1.2,ratio>=.8)
            grad = (((active*adv*ratio)[:,None]*(latents-mean)).T @ features)/(len(adv)*scale**2)
            model.decoder += .003*grad/max(1.,np.linalg.norm(grad))
            critic += .01*(inputs.T @ (returns-inputs@critic))/len(adv)
    return model
