import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Share: {} }));

import { noteMessage } from './share';

describe('noteMessage', () => {
  it('reads as plain words in another app', () => {
    expect(
      noteMessage(
        '**Morning**\n- Use [[item:dish-soap|Dish soap]]\n2. [Map](https://a.sg/x)\n# Evening\nRest',
      ),
    ).toBe('Morning\n• Use Dish soap\n2. Map (https://a.sg/x)\n\nEvening\nRest');
  });
});
