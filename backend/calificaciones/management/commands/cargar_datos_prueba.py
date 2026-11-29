"""Carga datos de prueba FICTICIOS. Uso: python manage.py cargar_datos_prueba"""

import os
from datetime import date
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction

from calificaciones.models import (
    Calificacion,
    Corredor,
    DetalleColumna,
    EventoCapital,
    Instrumento,
    Rol,
    Usuario,
)


class Command(BaseCommand):
    help = "Crea corredoras, roles, usuarios, el evento COPEC y una calificación oficial."

    @transaction.atomic
    def handle(self, *args, **options):
        clave = os.getenv("CLAVE_USUARIOS_PRUEBA", "Nuam.Prueba2026")

        # 1. Roles
        roles = {}
        for nombre, _ in Rol.OPCIONES:
            roles[nombre], _ = Rol.objects.get_or_create(nombre=nombre)

        # 2. Corredoras (RUT ficticios)
        corredora_a, _ = Corredor.objects.get_or_create(
            rut="76111111-1", defaults={"razon_social": "Corredora A"}
        )
        corredora_b, _ = Corredor.objects.get_or_create(
            rut="76222222-2", defaults={"razon_social": "Corredora B"}
        )

        # 3. Un usuario por rol
        usuarios = [
            ("admin_nuam", roles[Rol.ADMINISTRADOR], None, True),
            ("corredor_a", roles[Rol.CORREDOR], corredora_a, False),
            ("corredor_b", roles[Rol.CORREDOR], corredora_b, False),
            ("auditor_nuam", roles[Rol.AUDITOR], None, False),
        ]
        for username, rol, corredor, es_admin in usuarios:
            usuario, creado = Usuario.objects.get_or_create(
                username=username,
                defaults={
                    "rol": rol,
                    "corredor": corredor,
                    "is_staff": es_admin,
                    "is_superuser": es_admin,
                },
            )
            if creado:
                usuario.set_password(clave)
                usuario.save()

        # 4. Instrumento y evento COPEC, ejercicio 2026, secuencia 10.452
        copec, _ = Instrumento.objects.get_or_create(
            nemotecnico="COPEC",
            mercado="Acciones",
            defaults={"descripcion": "Empresas Copec S.A."},
        )
        evento, _ = EventoCapital.objects.get_or_create(
            instrumento=copec,
            ejercicio=2026,
            secuencia=10452,
            defaults={
                "fecha_pago": date(2026, 5, 12),
                "descripcion": "Dividendo definitivo",
                "isfut": False,
            },
        )

        # 5. Calificación OFICIAL de la Bolsa (corredor vacío)
        oficial, creada = Calificacion.objects.get_or_create(
            evento=evento,
            corredor=None,
            defaults={"origen": Calificacion.ORIGEN_BOLSA},
        )
        if creada:
            for columna, monto, factor in [
                (8, "522774.31", "0.52277431"),
                (9, "174000.52", "0.17400052"),
                (10, "303225.17", "0.30322517"),
            ]:
                DetalleColumna.objects.create(
                    calificacion=oficial,
                    columna=columna,
                    monto=Decimal(monto),
                    factor=Decimal(factor),
                )

        self.stdout.write(self.style.SUCCESS("Datos de prueba cargados correctamente."))