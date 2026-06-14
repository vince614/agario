/**
 * Pellet de nourriture. Statique : pas de vitesse, pas besoin d'interpolation
 * cote client (donc pas d'ID transmis dans le snapshot). On garde un ID serveur
 * uniquement pour la suppression en O(1) dans la Map du monde.
 */
export class Food {
  constructor(
    public readonly id: number,
    public readonly x: number,
    public readonly y: number,
    public readonly color: number,
  ) {}
}
