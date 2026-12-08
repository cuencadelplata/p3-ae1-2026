import type { DriverAvailabilityChangedEvent, TripEvent } from '../../domain/entities/location.entity.js';
import type { EventPublisher } from '../../ports/event-publisher.port.js';
import type { LocationRepository } from '../../ports/location-repository.port.js';
import { Logger } from '../../infrastructure/logger/structured.logger.js';

// Tipos de evento de viaje que M4 sabe procesar (nombres de M6 en español y en inglés)
const TRIP_STARTED_TYPES = ['tripstarted', 'viaje.iniciado'];
const TRIP_ENDED_TYPES = ['tripcompleted', 'viaje.finalizado', 'tripcancelled', 'viaje.cancelado'];

export function isKnownTripEventType(eventType: string): boolean {
  const normalized = eventType.toLowerCase();
  return TRIP_STARTED_TYPES.includes(normalized) || TRIP_ENDED_TYPES.includes(normalized);
}

export class TripEventHandler {
  public constructor(
    private readonly locationRepository: LocationRepository,
    private readonly eventPublisher: EventPublisher,
    // Tiempo de vida (segundos) de la ubicación en Redis; llega desde LOCATION_TTL_SECONDS
    private readonly locationTtlSeconds = 60
  ) {}

  public async handleTripEvent(event: TripEvent): Promise<void> {
    const { driverId, eventType, eventId } = event;

    if (!Number.isInteger(driverId) || driverId <= 0) {
      Logger.warn(`Evento de viaje ignorado: driverId no es un entero válido (${driverId})`, { eventId, driverId });
      return;
    }

    const currentLocation = await this.locationRepository.get(driverId);

    if (!currentLocation) {
      Logger.warn(`No se encontró ubicación activa en Redis para el conductor ${driverId} al procesar ${eventType}`, {
        eventId,
        driverId,
        eventType
      });
      return;
    }

    // Normalización de tipos de evento (soporta propuesta previa 'TripStarted' y propuesta M6 'viaje.iniciado')
    const normalizedType = String(eventType).toLowerCase();
    let newAvailability = currentLocation.available;

    if (TRIP_STARTED_TYPES.includes(normalizedType)) {
      newAvailability = false;
    } else if (TRIP_ENDED_TYPES.includes(normalizedType)) {
      newAvailability = true;
    }

    if (currentLocation.available !== newAvailability) {
      const updatedLocation = {
        ...currentLocation,
        available: newAvailability,
        updatedAt: new Date().toISOString()
      };

      await this.locationRepository.saveIfNewer(updatedLocation, this.locationTtlSeconds);

      Logger.info(
        `Disponibilidad del conductor ${driverId} actualizada a ${newAvailability} por evento ${eventType}`,
        { eventId, driverId, available: newAvailability }
      );

      const availabilityEvent: DriverAvailabilityChangedEvent = {
        eventId: `avail-${eventId}-${Date.now()}`,
        driverId,
        available: newAvailability,
        timestamp: new Date().toISOString()
      };

      await this.eventPublisher.publishDriverAvailabilityChanged(availabilityEvent);
    }
  }
}
