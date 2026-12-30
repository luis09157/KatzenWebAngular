SET HEADING OFF;
select 'U|' || cast(max(vendido_en) as varchar(24)) from ventatickets where esta_cancelado='f' and esta_abierto='f';
select 'T|' || id || '|' || coalesce(folio,0) || '|' || cast(vendido_en as varchar(24)) || '|' || total || '|' || coalesce(ganancia,0) || '|' || coalesce(forma_pago,'') || '|' || coalesce(total_devuelto,0)
  from ventatickets where esta_cancelado='f' and esta_abierto='f' order by id;
select 'L|' || a.ticket_id || '|' || replace(coalesce(a.producto_codigo,''),'|',' ') || '|' || replace(replace(replace(coalesce(a.producto_nombre,''),'|',' '),ascii_char(13),' '),ascii_char(10),' ') || '|' || a.cantidad || '|' || a.precio_usado || '|' || replace(coalesce(d.nombre,''),'|',' ')
  from ventatickets t join ventatickets_articulos a on a.ticket_id=t.id left join departamentos d on d.id=a.departamento_id
  where t.esta_cancelado='f' and t.esta_abierto='f' order by a.ticket_id, a.id;
select 'M|' || id || '|' || tipo || '|' || monto || '|' || cast(cuando_fue as varchar(24)) || '|' || replace(replace(replace(coalesce(comentarios,''),'|',' '),ascii_char(13),' '),ascii_char(10),' ') from movimientos order by id;
select 'H|' || id || '|' || tipo || '|' || coalesce(habia,0) || '|' || coalesce(cantidad,0) || '|' || cast(cuando_fue as varchar(24)) || '|' || replace(coalesce(codigo_producto,''),'|',' ') from historial_inventario order by id;
