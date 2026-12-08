import { describe, expect, it, vi } from 'vitest';
import { TripEventHandler } from '../../src/application/event-handlers/trip-event.handler.js';
import { MemoryLocationRepository } from '../../src/infrastructure/redis/memory-location.repository.js';
import type { EventPublisher } from '../../src/ports/event-publisher.port.js';

describe('TripEventHandler - tiempo de vida de la ubicación', () => {
  it('usa el TTL configurado al guardar el cambio de disponibilidad', async () => {
    const repository = new MemoryLocationRepository();
    const publisher: EventPublisher = { publishDriverAvailabilityChanged: vi.fn() };

    await repository.saveIfNewer({
      driverId: 7,
      latitude: -27.4692,
      longitude: -58.8306,
      vehicleType: 'AUTO',
      available: true,
      updatedAt: new Date(Date.now() - 1_000).toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString()
    }, 60);

    const saveSpy = vi.spyOn(repository, 'saveIfNewer');
    const handler = new TripEventHandler(repository, publisher, 120);

    await handler.handleTripEvent({
      eventId: 'evt-ttl',
      tripId: 'trip-1',
      driverId: 7,
      eventType: 'viaje.iniciado',
      timestamp: new Date().toISOString()
    });

    expect(saveSpy).toHaveBeenCalledWith(expect.objectContaining({ available: false }), 120);
  });
});
